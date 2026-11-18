import type { AppState, ItemStatus, OrderItem } from '@shared/types';

/** Operaciones que el celular guarda y reintenta hasta que el servidor las acepta. */
export type Op =
  | { kind: 'add'; opId: string; items: Array<Pick<OrderItem, 'id' | 'table' | 'name' | 'priceCents' | 'qty' | 'note' | 'station'>> }
  | { kind: 'status'; opId: string; id: string; status: ItemStatus }
  | { kind: 'close'; opId: string; table: number };

/** Una operación aún sin `opId` (se le asigna al guardarla). */
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
export type OpInput = DistributiveOmit<Op, 'opId'>;

const KEY = 'comanda.outbox';

export function loadOutbox(): Op[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as Op[]) : [];
  } catch {
    return [];
  }
}
export function saveOutbox(ops: Op[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ops));
  } catch {
    /* ignorar */
  }
}

/** Vista optimista: el estado del servidor con las operaciones pendientes aplicadas encima. */
export function applyOutbox(state: AppState, ops: Op[], waiterId: string, now = Date.now()): AppState {
  if (ops.length === 0) return state;
  let items = state.items.slice();
  for (const op of ops) {
    if (op.kind === 'add') {
      for (const i of op.items) {
        if (items.some((x) => x.id === i.id)) continue; // el servidor ya lo tiene
        items.push({ ...i, status: 'pedido', waiterId, createdAt: now, updatedAt: now });
      }
    } else if (op.kind === 'status') {
      items = items.map((x) => (x.id === op.id ? { ...x, status: op.status } : x));
    } else {
      items = items.filter((x) => x.table !== op.table);
    }
  }
  return { ...state, items };
}

export const isPending = (ops: Op[], itemId: string) => ops.some((o) => o.kind === 'add' && o.items.some((i) => i.id === itemId));
