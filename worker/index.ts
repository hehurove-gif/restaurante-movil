import { z } from 'zod';
import { hashPin, signToken, verifyPin, verifyToken } from './auth';
import { allowedNextStatuses, distributeTables } from '../shared/logic';
import { itemStatuses, roles, stations, type AppState, type ItemStatus, type OrderItem, type Role, type StaffMember } from '../shared/types';

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SESSION_SECRET: string;
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const pin = z.string().regex(/^\d{4,6}$/, 'El PIN debe tener de 4 a 6 dígitos');
const name = z.string().trim().min(1).max(40);
const nameKey = (n: string) => n.trim().toLowerCase();

const MAX_USER_ATTEMPTS = 5;
// En un restaurante todos comparten la IP del wifi: el límite por IP es más amplio que el de cada usuario.
const MAX_IP_ATTEMPTS = 30;
const WINDOW_MS = 10 * 60 * 1000;

interface Staff extends StaffMember {
  active: number;
}

async function bump(env: Env) {
  return env.DB.prepare("UPDATE meta SET value = value + 1 WHERE key = 'rev'");
}

async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, 'JSON inválido');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((i) => i.message).join('; '));
  return parsed.data;
}

async function authenticate(req: Request, env: Env): Promise<Staff> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const payload = token ? await verifyToken(env.SESSION_SECRET, token) : null;
  if (!payload) throw new HttpError(401, 'Sesión no válida');
  const row = await env.DB.prepare('SELECT id, name, role, active FROM waiters WHERE id = ?').bind(payload.id).first<Staff>();
  if (!row || !row.active) throw new HttpError(401, 'Usuario desactivado');
  return row;
}

function requireRole(user: Staff, ...allowed: Role[]) {
  if (!allowed.includes(user.role)) throw new HttpError(403, 'No tienes permiso para esto');
}

async function currentRev(env: Env): Promise<number> {
  const r = await env.DB.prepare("SELECT value FROM meta WHERE key = 'rev'").first<{ value: number }>();
  return r?.value ?? 0;
}

async function buildState(env: Env): Promise<AppState> {
  const [meta, staff, assigns, items] = await env.DB.batch([
    env.DB.prepare("SELECT key, value FROM meta WHERE key IN ('rev','tables')"),
    env.DB.prepare('SELECT id, name, role FROM waiters WHERE active = 1 ORDER BY created_at'),
    env.DB.prepare('SELECT table_no, waiter_id FROM assignments WHERE waiter_id IS NOT NULL'),
    env.DB.prepare('SELECT * FROM items WHERE closed_at IS NULL ORDER BY created_at'),
  ]);
  const m = Object.fromEntries((meta!.results as { key: string; value: number }[]).map((r) => [r.key, r.value]));
  const tables = m.tables ?? 10;
  const assignments: Record<string, string> = {};
  for (const a of assigns!.results as { table_no: number; waiter_id: string }[]) {
    if (a.table_no <= tables) assignments[String(a.table_no)] = a.waiter_id;
  }
  const mapped: OrderItem[] = (items!.results as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    table: r.table_no as number,
    name: r.name as string,
    priceCents: r.price_cents as number,
    qty: r.qty as number,
    note: r.note as string,
    status: r.status as ItemStatus,
    station: r.station as OrderItem['station'],
    waiterId: r.waiter_id as string,
    createdAt: r.created_at as number,
    updatedAt: r.updated_at as number,
  }));
  return { rev: m.rev ?? 0, tables, staff: staff!.results as unknown as StaffMember[], assignments, items: mapped };
}

/* ---------- inicio de sesión ---------- */

async function checkRate(env: Env, key: string, max: number) {
  const now = Date.now();
  const row = await env.DB.prepare('SELECT count, window_start FROM login_attempts WHERE key = ?').bind(key).first<{ count: number; window_start: number }>();
  if (row && now - row.window_start < WINDOW_MS && row.count >= max) {
    throw new HttpError(429, 'Demasiados intentos. Espera unos minutos.');
  }
}

async function registerFailure(env: Env, key: string) {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO login_attempts (key, count, window_start) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN ?2 - window_start >= ?3 THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN ?2 - window_start >= ?3 THEN ?2 ELSE window_start END`,
  )
    .bind(key, now, WINDOW_MS)
    .run();
}

async function login(req: Request, env: Env) {
  const { name: n, pin: p } = await body(req, z.object({ name, pin }));
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';
  const nk = nameKey(n);
  // límite por usuario y por IP: el PIN es corto, así que se bloquean los intentos repetidos
  const keys = [`u:${nk}`, `ip:${ip}`];
  await checkRate(env, keys[0]!, MAX_USER_ATTEMPTS);
  await checkRate(env, keys[1]!, MAX_IP_ATTEMPTS);
  const row = await env.DB.prepare('SELECT id, name, role, active, pin_hash FROM waiters WHERE name_key = ?').bind(nk).first<Staff & { pin_hash: string }>();
  const ok = row && row.active && (await verifyPin(p, row.pin_hash));
  if (!ok) {
    for (const k of keys) await registerFailure(env, k);
    throw new HttpError(401, 'Nombre o PIN incorrectos');
  }
  await env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(`u:${nk}`).run();
  const token = await signToken(env.SESSION_SECRET, row.id);
  return json({ token, user: { id: row.id, name: row.name, role: row.role } });
}

async function setup(req: Request, env: Env, onlyCheck: boolean) {
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM waiters').first<{ n: number }>();
  const needed = (count?.n ?? 0) === 0;
  if (onlyCheck) return json({ needed });
  if (!needed) throw new HttpError(409, 'Ya está configurado');
  const { name: n, pin: p } = await body(req, z.object({ name, pin: pin }));
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO waiters (id, name, name_key, pin_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').bind(id, n, nameKey(n), await hashPin(p), 'admin', Date.now()),
    await bump(env),
  ]);
  return json({ token: await signToken(env.SESSION_SECRET, id), user: { id, name: n, role: 'admin' } });
}

/* ---------- estado ---------- */

async function getState(req: Request, env: Env) {
  await authenticate(req, env);
  const since = Number(new URL(req.url).searchParams.get('since'));
  const rev = await currentRev(env);
  if (Number.isFinite(since) && since === rev && new URL(req.url).searchParams.has('since')) return json({ rev, unchanged: true });
  return json(await buildState(env));
}

/* ---------- pedidos ---------- */

const itemInput = z.object({
  id: z.string().uuid(),
  table: z.number().int().min(1).max(200),
  name: z.string().trim().min(1).max(80),
  priceCents: z.number().int().min(0).max(10_000_000),
  qty: z.number().int().min(1).max(50),
  note: z.string().trim().max(140).default(''),
  station: z.enum(stations).default('cocina'),
});

async function addItems(req: Request, env: Env, user: Staff) {
  requireRole(user, 'admin', 'waiter');
  const { items } = await body(req, z.object({ items: z.array(itemInput).min(1).max(40) }));
  const tables = (await buildMeta(env)).tables;
  if (items.some((i) => i.table > tables)) throw new HttpError(400, 'Esa mesa no existe');
  const now = Date.now();
  // INSERT OR IGNORE: si el celular reintenta un envío, no se duplica
  await env.DB.batch([
    ...items.map((i) =>
      env.DB
        .prepare("INSERT OR IGNORE INTO items (id, table_no, name, price_cents, qty, note, status, station, waiter_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'pedido', ?, ?, ?, ?)")
        .bind(i.id, i.table, i.name, i.priceCents, i.qty, i.note, i.station, user.id, now, now),
    ),
    await bump(env),
  ]);
  return json({ ok: true, rev: await currentRev(env) });
}

async function buildMeta(env: Env) {
  const r = await env.DB.prepare("SELECT value FROM meta WHERE key = 'tables'").first<{ value: number }>();
  return { tables: r?.value ?? 10 };
}

async function setStatus(req: Request, env: Env, user: Staff, id: string) {
  const { status } = await body(req, z.object({ status: z.enum(itemStatuses) }));
  const item = await env.DB.prepare('SELECT status, closed_at FROM items WHERE id = ?').bind(id).first<{ status: ItemStatus; closed_at: number | null }>();
  if (!item || item.closed_at) throw new HttpError(404, 'Artículo no encontrado');
  if (item.status === status) return json({ ok: true, rev: await currentRev(env) }); // idempotente
  if (!allowedNextStatuses(item.status, user.role).includes(status)) throw new HttpError(409, `No se puede pasar de ${item.status} a ${status}`);
  await env.DB.batch([env.DB.prepare('UPDATE items SET status = ?, updated_at = ? WHERE id = ?').bind(status, Date.now(), id), await bump(env)]);
  return json({ ok: true, rev: await currentRev(env) });
}

async function closeTable(env: Env, user: Staff, table: number) {
  requireRole(user, 'admin', 'waiter');
  await env.DB.batch([env.DB.prepare('UPDATE items SET closed_at = ? WHERE table_no = ? AND closed_at IS NULL').bind(Date.now(), table), await bump(env)]);
  return json({ ok: true, rev: await currentRev(env) });
}

/* ---------- administración ---------- */

async function createStaff(req: Request, env: Env, user: Staff) {
  requireRole(user, 'admin');
  const { name: n, pin: p, role } = await body(req, z.object({ name, pin, role: z.enum(roles) }));
  const exists = await env.DB.prepare('SELECT id FROM waiters WHERE name_key = ?').bind(nameKey(n)).first();
  if (exists) throw new HttpError(409, 'Ya existe alguien con ese nombre');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO waiters (id, name, name_key, pin_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').bind(crypto.randomUUID(), n, nameKey(n), await hashPin(p), role, Date.now()),
    await bump(env),
  ]);
  return json({ ok: true });
}

async function deactivateStaff(env: Env, user: Staff, id: string) {
  requireRole(user, 'admin');
  if (id === user.id) throw new HttpError(400, 'No puedes desactivarte a ti mismo');
  await env.DB.batch([
    env.DB.prepare('UPDATE waiters SET active = 0 WHERE id = ?').bind(id),
    env.DB.prepare('UPDATE assignments SET waiter_id = NULL WHERE waiter_id = ?').bind(id),
    await bump(env),
  ]);
  return json({ ok: true });
}

async function resetPin(req: Request, env: Env, user: Staff, id: string) {
  requireRole(user, 'admin');
  const { pin: p } = await body(req, z.object({ pin }));
  await env.DB.prepare('UPDATE waiters SET pin_hash = ? WHERE id = ?').bind(await hashPin(p), id).run();
  return json({ ok: true });
}

async function saveAssignments(req: Request, env: Env, user: Staff) {
  requireRole(user, 'admin');
  const { assignments } = await body(req, z.object({ assignments: z.record(z.string().regex(/^\d+$/), z.string().nullable()) }));
  const ids = new Set(((await env.DB.prepare("SELECT id FROM waiters WHERE active = 1 AND role IN ('waiter','admin')").all()).results as { id: string }[]).map((r) => r.id));
  const stmts = [];
  for (const [t, w] of Object.entries(assignments)) {
    if (w !== null && !ids.has(w)) throw new HttpError(400, 'Mesero no válido');
    stmts.push(env.DB.prepare('INSERT INTO assignments (table_no, waiter_id) VALUES (?, ?) ON CONFLICT(table_no) DO UPDATE SET waiter_id = excluded.waiter_id').bind(Number(t), w));
  }
  await env.DB.batch([...stmts, await bump(env)]);
  return json({ ok: true });
}

async function autoAssign(env: Env, user: Staff) {
  requireRole(user, 'admin');
  const { tables } = await buildMeta(env);
  const waiters = (await env.DB.prepare("SELECT id FROM waiters WHERE active = 1 AND role = 'waiter' ORDER BY created_at").all()).results as { id: string }[];
  const map = distributeTables(tables, waiters.map((w) => w.id));
  const stmts = [env.DB.prepare('DELETE FROM assignments')];
  for (const [t, w] of Object.entries(map)) stmts.push(env.DB.prepare('INSERT INTO assignments (table_no, waiter_id) VALUES (?, ?)').bind(Number(t), w));
  await env.DB.batch([...stmts, await bump(env)]);
  return json({ ok: true });
}

async function setTables(req: Request, env: Env, user: Staff) {
  requireRole(user, 'admin');
  const { tables } = await body(req, z.object({ tables: z.number().int().min(1).max(60) }));
  await env.DB.batch([env.DB.prepare("UPDATE meta SET value = ? WHERE key = 'tables'").bind(tables), await bump(env)]);
  return json({ ok: true });
}

/* ---------- router ---------- */

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const m = req.method;

  if (path === '/api/setup' && m === 'GET') return setup(req, env, true);
  if (path === '/api/setup' && m === 'POST') return setup(req, env, false);
  if (path === '/api/login' && m === 'POST') return login(req, env);
  if (path === '/api/state' && m === 'GET') return getState(req, env);

  const user = await authenticate(req, env);
  if (path === '/api/me' && m === 'GET') return json({ id: user.id, name: user.name, role: user.role });
  if (path === '/api/items' && m === 'POST') return addItems(req, env, user);

  let match = path.match(/^\/api\/items\/([\w-]+)\/status$/);
  if (match && m === 'POST') return setStatus(req, env, user, match[1]!);
  match = path.match(/^\/api\/tables\/(\d+)\/close$/);
  if (match && m === 'POST') return closeTable(env, user, Number(match[1]));

  if (path === '/api/staff' && m === 'POST') return createStaff(req, env, user);
  match = path.match(/^\/api\/staff\/([\w-]+)$/);
  if (match && m === 'DELETE') return deactivateStaff(env, user, match[1]!);
  match = path.match(/^\/api\/staff\/([\w-]+)\/pin$/);
  if (match && m === 'POST') return resetPin(req, env, user, match[1]!);
  if (path === '/api/assignments' && m === 'PUT') return saveAssignments(req, env, user);
  if (path === '/api/assignments/auto' && m === 'POST') return autoAssign(env, user);
  if (path === '/api/settings/tables' && m === 'PUT') return setTables(req, env, user);

  throw new HttpError(404, 'No encontrado');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (!new URL(req.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) return json({ error: 'Falta configurar SESSION_SECRET' }, 500);
    try {
      return await route(req, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Error interno' }, 500);
    }
  },
};
