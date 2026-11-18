import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState, ItemStatus, Role, StateResponse } from '@shared/types';
import { api, ApiError, getToken, setToken } from '@/lib/api';
import { applyOutbox, loadOutbox, saveOutbox, type Op, type OpInput } from '@/lib/outbox';

export interface User {
  id: string;
  name: string;
  role: Role;
}

const EMPTY: AppState = { rev: -1, tables: 10, staff: [], assignments: {}, items: [] };
const POLL_MS = 3000;

interface Ctx {
  user: User | null;
  booting: boolean;
  login: (name: string, pin: string) => Promise<void>;
  setup: (name: string, pin: string) => Promise<void>;
  logout: () => void;
  state: AppState;
  loaded: boolean;
  online: boolean;
  pending: number;
  /** ids de artículos que aún no confirmó el servidor */
  pendingIds: Set<string>;
  notice: string | null;
  clearNotice: () => void;
  refresh: () => Promise<void>;
  sendOp: (op: OpInput) => void;
  setStatus: (id: string, status: ItemStatus) => void;
}

const C = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [server, setServer] = useState<AppState>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [online, setOnline] = useState(true);
  const [outbox, setOutbox] = useState<Op[]>(loadOutbox);
  const [notice, setNotice] = useState<string | null>(null);
  const outboxRef = useRef(outbox);
  const flushing = useRef(false);
  const revRef = useRef(-1);

  const commitOutbox = useCallback((next: Op[]) => {
    outboxRef.current = next;
    saveOutbox(next);
    setOutbox(next);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setServer(EMPTY);
    revRef.current = -1;
    setLoaded(false);
    commitOutbox([]);
  }, [commitOutbox]);

  useEffect(() => {
    window.addEventListener('comanda:logout', logout);
    return () => window.removeEventListener('comanda:logout', logout);
  }, [logout]);

  // al abrir la app: ¿hay sesión guardada?
  useEffect(() => {
    (async () => {
      if (getToken()) {
        try {
          setUser(await api<User>('GET', '/api/me'));
        } catch (e) {
          // sin conexión: se conserva la sesión; con 401 ya se cerró sola
          if (e instanceof ApiError && e.status === 0) {
            try {
              const cached = JSON.parse(localStorage.getItem('comanda.user') ?? 'null');
              if (cached) setUser(cached as User);
            } catch {
              /* ignorar */
            }
          }
        }
      }
      setBooting(false);
    })();
  }, []);

  useEffect(() => {
    try {
      if (user) localStorage.setItem('comanda.user', JSON.stringify(user));
      else localStorage.removeItem('comanda.user');
    } catch {
      /* ignorar */
    }
  }, [user]);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      while (outboxRef.current.length > 0) {
        const op = outboxRef.current[0]!;
        try {
          if (op.kind === 'add') await api('POST', '/api/items', { items: op.items });
          else if (op.kind === 'status') await api('POST', `/api/items/${op.id}/status`, { status: op.status });
          else await api('POST', `/api/tables/${op.table}/close`);
        } catch (e) {
          if (e instanceof ApiError && e.status === 0) {
            setOnline(false);
            return; // sigue sin conexión: se reintenta en el siguiente ciclo
          }
          // el servidor lo rechazó (p. ej. ya estaba entregado): se descarta y se avisa
          if (e instanceof ApiError && e.status !== 401) setNotice(`No se aplicó un cambio: ${e.message}`);
        }
        commitOutbox(outboxRef.current.slice(1));
      }
    } finally {
      flushing.current = false;
    }
  }, [commitOutbox]);

  const refresh = useCallback(async () => {
    if (!getToken()) return;
    await flush();
    try {
      const r = await api<StateResponse>('GET', `/api/state?since=${revRef.current}`);
      setOnline(true);
      if (!('unchanged' in r)) {
        revRef.current = r.rev;
        setServer(r);
      }
      setLoaded(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) setOnline(false);
    }
  }, [flush]);

  useEffect(() => {
    if (!user) return;
    refresh();
    const tick = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [user, refresh]);

  const enter = useCallback(async (path: string, name: string, pin: string) => {
    const r = await api<{ token: string; user: User }>('POST', path, { name, pin });
    setToken(r.token);
    setUser(r.user);
  }, []);

  const sendOp: Ctx['sendOp'] = useCallback(
    (op) => {
      commitOutbox([...outboxRef.current, { ...op, opId: crypto.randomUUID() } as Op]);
      void flush().then(refresh);
    },
    [commitOutbox, flush, refresh],
  );

  const setStatus = useCallback((id: string, status: ItemStatus) => sendOp({ kind: 'status', id, status }), [sendOp]);

  const state = useMemo(() => applyOutbox(server, outbox, user?.id ?? ''), [server, outbox, user]);

  const value: Ctx = {
    user,
    booting,
    login: (n, p) => enter('/api/login', n, p),
    setup: (n, p) => enter('/api/setup', n, p),
    logout,
    state,
    loaded,
    online,
    pending: outbox.length,
    pendingIds: new Set(outbox.flatMap((o) => (o.kind === 'add' ? o.items.map((i) => i.id) : []))),
    notice,
    clearNotice: () => setNotice(null),
    refresh,
    sendOp,
    setStatus,
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}
