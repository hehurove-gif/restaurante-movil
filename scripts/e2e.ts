/**
 * Prueba de extremo a extremo contra el Worker local.
 * Uso: `npm run db:local && npm run dev:api` en una terminal y `npm run e2e` en otra.
 * Usa una base de datos VACÍA (si ya hay usuarios, aborta para no tocar datos reales).
 */
export {};
const BASE = process.env.BASE ?? 'http://localhost:8787';

let fails = 0;
const ok = (cond: unknown, msg: string) => {
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    fails++;
    console.error(`  ✗ ${msg}`);
  }
};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any };
}

const setupInfo = await call('GET', '/api/setup');
if (!setupInfo.data.needed) {
  console.error('La base de datos ya tiene usuarios; para esta prueba usa una vacía.');
  process.exit(2);
}

console.log('Configuración inicial');
const admin = await call('POST', '/api/setup', { name: 'Admin', pin: '9999' });
ok(admin.status === 200 && admin.data.user.role === 'admin', 'crea el primer administrador');
const T = admin.data.token as string;
ok((await call('POST', '/api/setup', { name: 'Otro', pin: '1234' })).status === 409, 'no permite configurar dos veces');

console.log('Personal y mesas');
for (const [n, p, r] of [['Ana', '1111', 'waiter'], ['Beto', '2222', 'waiter'], ['Carla', '3333', 'waiter'], ['Dani', '4444', 'waiter'], ['Cocina', '5555', 'kitchen']] as const) {
  ok((await call('POST', '/api/staff', { name: n, pin: p, role: r }, T)).status === 200, `crea ${n} (${r})`);
}
ok((await call('POST', '/api/staff', { name: 'ana', pin: '1234', role: 'waiter' }, T)).status === 409, 'rechaza nombre repetido (sin importar mayúsculas)');
ok((await call('POST', '/api/staff', { name: 'X', pin: '12', role: 'waiter' }, T)).status === 400, 'rechaza PIN corto');
ok((await call('POST', '/api/assignments/auto', undefined, T)).status === 200, 'reparte mesas automáticamente');
let st = (await call('GET', '/api/state', undefined, T)).data;
const perWaiter: Record<string, number> = {};
for (const w of Object.values(st.assignments) as string[]) perWaiter[w] = (perWaiter[w] ?? 0) + 1;
ok(JSON.stringify(Object.values(perWaiter).sort((a, b) => b - a)) === '[3,3,2,2]', 'quedan 3,3,2,2 mesas');
ok(st.tables === 10, 'hay 10 mesas');

console.log('Inicio de sesión');
const ana = await call('POST', '/api/login', { name: 'Ana', pin: '1111' });
ok(ana.status === 200 && ana.data.user.role === 'waiter', 'Ana entra con su PIN');
const cocina = await call('POST', '/api/login', { name: 'cocina', pin: '5555' });
ok(cocina.status === 200, 'cocina entra (nombre sin distinguir mayúsculas)');
const A = ana.data.token as string;
const daniLogin = await call('POST', '/api/login', { name: 'Dani', pin: '4444' });
const D = daniLogin.data.token as string;
const K = cocina.data.token as string;
ok((await call('GET', '/api/state')).status === 401, 'sin token => 401');
ok((await call('GET', '/api/state', undefined, 'x.y')).status === 401, 'token falso => 401');
ok((await call('POST', '/api/staff', { name: 'Z', pin: '1234', role: 'waiter' }, A)).status === 403, 'un mesero no administra personal');

console.log('Pedidos');
const id1 = crypto.randomUUID();
const item = { id: id1, table: 2, name: 'Taco', priceCents: 3500, qty: 2, note: 'sin cebolla', station: 'cocina' };
ok((await call('POST', '/api/items', { items: [item] }, A)).status === 200, 'Ana envía un pedido');
ok((await call('POST', '/api/items', { items: [item] }, A)).status === 200, 'reenviar el mismo pedido no falla');
st = (await call('GET', '/api/state', undefined, A)).data;
ok(st.items.length === 1, 'el reintento no duplica el artículo');
ok((await call('POST', '/api/items', { items: [{ ...item, id: crypto.randomUUID(), table: 11 }] }, A)).status === 400, 'rechaza mesa inexistente');
ok((await call('POST', '/api/items', { items: [item] }, K)).status === 403, 'cocina no puede crear pedidos');
const unchanged = await call('GET', `/api/state?since=${st.rev}`, undefined, A);
ok(unchanged.data.unchanged === true, 'since=rev actual => sin cambios');
ok((await call('GET', `/api/state?since=${st.rev - 1}`, undefined, A)).data.items?.length === 1, 'since viejo => estado completo');

console.log('Estados');
ok((await call('POST', `/api/items/${id1}/status`, { status: 'entregado' }, K)).status === 409, 'cocina no puede marcar entregado');
ok((await call('POST', `/api/items/${id1}/status`, { status: 'preparando' }, K)).status === 200, 'cocina marca preparando');
ok((await call('POST', `/api/items/${id1}/status`, { status: 'listo' }, K)).status === 200, 'cocina marca listo');
ok((await call('POST', `/api/items/${id1}/status`, { status: 'listo' }, K)).status === 200, 'repetir el mismo estado es idempotente');
ok((await call('POST', `/api/items/${id1}/status`, { status: 'entregado' }, A)).status === 200, 'mesero marca entregado');
ok((await call('POST', `/api/items/${id1}/status`, { status: 'pedido' }, A)).status === 409, 'no se puede regresar a pedido');

console.log('Cuenta');
await call('POST', '/api/items', { items: [{ id: crypto.randomUUID(), table: 2, name: 'Agua', priceCents: 2000, qty: 1, note: '', station: 'barra' }] }, A);
ok((await call('POST', '/api/tables/2/close', undefined, K)).status === 403, 'cocina no cierra cuentas');
ok((await call('POST', '/api/tables/2/close', undefined, A)).status === 200, 'mesero cierra la cuenta');
st = (await call('GET', '/api/state', undefined, A)).data;
ok(st.items.length === 0, 'la mesa queda vacía tras cerrar la cuenta');

console.log('Límite de intentos');
let last = 0;
for (let i = 0; i < 6; i++) last = (await call('POST', '/api/login', { name: 'Beto', pin: '0000' })).status;
ok(last === 429, 'tras 5 PIN incorrectos se bloquea');
ok((await call('POST', '/api/login', { name: 'Beto', pin: '2222' })).status === 429, 'ni el PIN correcto entra mientras dura el bloqueo');

console.log('Desactivar personal');
const dani = st.staff.find((s: any) => s.name === 'Dani');
ok((await call('DELETE', `/api/staff/${dani.id}`, undefined, T)).status === 200, 'admin desactiva a Dani');
st = (await call('GET', '/api/state', undefined, T)).data;
ok(!Object.values(st.assignments).includes(dani.id), 'sus mesas quedan sin asignar');
ok((await call('GET', '/api/state', undefined, D)).status === 401, 'la sesión de Dani deja de servir');
ok((await call('POST', '/api/login', { name: 'Ana', pin: '1111' })).status === 200, 'los demás siguen entrando aunque Beto se bloqueó (misma IP)');

console.log(fails === 0 ? '\nTodo bien ✔' : `\n${fails} comprobaciones fallaron ✘`);
process.exit(fails === 0 ? 0 : 1);
