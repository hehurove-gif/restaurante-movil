import type { ItemStatus, OrderItem } from './types';

export const STATUS_LABEL: Record<ItemStatus, string> = {
  pedido: 'Pedido',
  preparando: 'Preparando',
  listo: 'Listo',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

/** Reparte N mesas en bloques contiguos entre los meseros: 10 mesas y 4 meseros => 3,3,2,2. */
export function distributeTables(tables: number, waiterIds: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (waiterIds.length === 0 || tables <= 0) return out;
  const base = Math.floor(tables / waiterIds.length);
  const extra = tables % waiterIds.length;
  let table = 1;
  waiterIds.forEach((id, i) => {
    const count = base + (i < extra ? 1 : 0);
    for (let k = 0; k < count; k++) out[String(table++)] = id;
  });
  return out;
}

/** Cantidad de mesas por mesero, en el orden dado. */
export function distributionCounts(tables: number, waiters: number): number[] {
  if (waiters <= 0) return [];
  return Array.from({ length: waiters }, (_, i) => Math.floor(tables / waiters) + (i < tables % waiters ? 1 : 0));
}

export function itemTotalCents(item: Pick<OrderItem, 'priceCents' | 'qty' | 'status'>): number {
  return item.status === 'cancelado' ? 0 : item.priceCents * item.qty;
}

export function tableTotalCents(items: OrderItem[], table: number): number {
  return items.filter((i) => i.table === table).reduce((sum, i) => sum + itemTotalCents(i), 0);
}

export function formatMoney(cents: number, currency = 'MXN'): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(cents / 100);
}

/** Estados a los que se puede pasar desde el actual, según el rol. */
export function allowedNextStatuses(current: ItemStatus, role: 'admin' | 'waiter' | 'kitchen'): ItemStatus[] {
  if (current === 'entregado' || current === 'cancelado') return role === 'admin' ? [] : [];
  const kitchen: Record<string, ItemStatus[]> = {
    pedido: ['preparando', 'listo'],
    preparando: ['listo'],
    listo: [],
  };
  const waiter: Record<string, ItemStatus[]> = {
    pedido: ['cancelado', 'entregado'],
    preparando: ['entregado'],
    listo: ['entregado'],
  };
  if (role === 'kitchen') return kitchen[current] ?? [];
  if (role === 'waiter') return waiter[current] ?? [];
  return [...new Set([...(kitchen[current] ?? []), ...(waiter[current] ?? [])])];
}

/** Resumen por estado de una mesa, para la tarjeta de mesas. */
export function tableSummary(items: OrderItem[], table: number) {
  const mine = items.filter((i) => i.table === table && i.status !== 'cancelado');
  return {
    count: mine.reduce((n, i) => n + i.qty, 0),
    pending: mine.filter((i) => i.status === 'pedido' || i.status === 'preparando').length,
    ready: mine.filter((i) => i.status === 'listo').length,
    total: tableTotalCents(items, table),
  };
}
