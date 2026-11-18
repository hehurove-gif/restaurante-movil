export const roles = ['admin', 'waiter', 'kitchen'] as const;
export type Role = (typeof roles)[number];

export const itemStatuses = ['pedido', 'preparando', 'listo', 'entregado', 'cancelado'] as const;
export type ItemStatus = (typeof itemStatuses)[number];

export const stations = ['cocina', 'barra'] as const;
export type Station = (typeof stations)[number];

export interface StaffMember {
  id: string;
  name: string;
  role: Role;
}

export interface OrderItem {
  /** UUID generado en el celular: permite reintentar el envío sin duplicar. */
  id: string;
  table: number;
  name: string;
  priceCents: number;
  qty: number;
  note: string;
  status: ItemStatus;
  station: Station;
  waiterId: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppState {
  rev: number;
  tables: number;
  staff: StaffMember[];
  /** mesa -> id del mesero asignado */
  assignments: Record<string, string>;
  /** Solo los artículos de cuentas abiertas. */
  items: OrderItem[];
}

export type StateResponse = AppState | { rev: number; unchanged: true };
