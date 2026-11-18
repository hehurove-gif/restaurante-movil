import { describe, expect, it } from 'vitest';
import { allowedNextStatuses, distributeTables, distributionCounts, itemTotalCents, tableSummary, tableTotalCents } from '../shared/logic';
import { applyOutbox, type Op } from '../src/lib/outbox';
import { hashPin, signToken, verifyPin, verifyToken } from '../worker/auth';
import { menuSchema } from '../src/menuSchema';
import menuJson from '../content/menu.json';
import type { AppState, OrderItem } from '../shared/types';

const item = (o: Partial<OrderItem> = {}): OrderItem => ({
  id: 'i1', table: 1, name: 'Taco', priceCents: 3500, qty: 2, note: '', status: 'pedido', station: 'cocina', waiterId: 'w1', createdAt: 1, updatedAt: 1, ...o,
});
const base = (items: OrderItem[] = []): AppState => ({ rev: 1, tables: 10, staff: [], assignments: {}, items });

describe('reparto de mesas', () => {
  it('10 mesas y 4 meseros => 3,3,2,2', () => {
    expect(distributionCounts(10, 4)).toEqual([3, 3, 2, 2]);
    const map = distributeTables(10, ['a', 'b', 'c', 'd']);
    expect(Object.keys(map)).toHaveLength(10);
    expect([map['1'], map['3'], map['4'], map['6'], map['7'], map['8'], map['9'], map['10']]).toEqual(['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd']);
  });
  it('bloques contiguos: cada mesero recibe mesas seguidas', () => {
    const map = distributeTables(10, ['a', 'b', 'c', 'd']);
    expect(['1', '2', '3'].map((t) => map[t])).toEqual(['a', 'a', 'a']);
    expect(['4', '5', '6'].map((t) => map[t])).toEqual(['b', 'b', 'b']);
  });
  it('sin meseros no asigna nada y con más meseros que mesas deja a algunos sin mesa', () => {
    expect(distributeTables(10, [])).toEqual({});
    expect(distributionCounts(2, 3)).toEqual([1, 1, 0]);
  });
  it('siempre reparte todas las mesas', () => {
    for (let t = 1; t <= 30; t++) for (let w = 1; w <= 8; w++) expect(distributionCounts(t, w).reduce((a, b) => a + b, 0)).toBe(t);
  });
});

describe('cuentas', () => {
  it('suma por mesa y no cuenta cancelados', () => {
    const items = [item(), item({ id: 'i2', priceCents: 2000, qty: 1 }), item({ id: 'i3', status: 'cancelado' }), item({ id: 'i4', table: 2 })];
    expect(tableTotalCents(items, 1)).toBe(7000 + 2000);
    expect(itemTotalCents(item({ status: 'cancelado' }))).toBe(0);
  });
  it('resumen de mesa', () => {
    const s = tableSummary([item(), item({ id: 'i2', status: 'listo' })], 1);
    expect(s).toMatchObject({ count: 4, pending: 1, ready: 1, total: 14000 });
  });
});

describe('permisos de estados', () => {
  it('cocina avanza pero no entrega; mesero entrega pero no prepara', () => {
    expect(allowedNextStatuses('pedido', 'kitchen')).toEqual(['preparando', 'listo']);
    expect(allowedNextStatuses('listo', 'kitchen')).toEqual([]);
    expect(allowedNextStatuses('listo', 'waiter')).toEqual(['entregado']);
    expect(allowedNextStatuses('pedido', 'waiter')).toContain('cancelado');
    expect(allowedNextStatuses('preparando', 'waiter')).not.toContain('cancelado');
  });
  it('un artículo entregado o cancelado ya no cambia', () => {
    expect(allowedNextStatuses('entregado', 'admin')).toEqual([]);
    expect(allowedNextStatuses('cancelado', 'admin')).toEqual([]);
  });
});

describe('cola sin conexión (vista optimista)', () => {
  const add: Op = { kind: 'add', opId: 'o1', items: [{ id: 'n1', table: 3, name: 'Agua', priceCents: 2000, qty: 1, note: '', station: 'barra' }] };
  it('muestra el pedido pendiente como «pedido»', () => {
    const v = applyOutbox(base(), [add], 'w1');
    expect(v.items).toHaveLength(1);
    expect(v.items[0]).toMatchObject({ id: 'n1', status: 'pedido', waiterId: 'w1' });
  });
  it('no duplica si el servidor ya lo tiene', () => {
    expect(applyOutbox(base([item({ id: 'n1', table: 3 })]), [add], 'w1').items).toHaveLength(1);
  });
  it('aplica cambios de estado y cierres pendientes', () => {
    const v = applyOutbox(base([item(), item({ id: 'i2', table: 2 })]), [{ kind: 'status', opId: 'o2', id: 'i1', status: 'entregado' }], 'w1');
    expect(v.items.find((i) => i.id === 'i1')!.status).toBe('entregado');
    const closed = applyOutbox(base([item(), item({ id: 'i2', table: 2 })]), [{ kind: 'close', opId: 'o3', table: 1 }], 'w1');
    expect(closed.items.map((i) => i.id)).toEqual(['i2']);
  });
  it('sin operaciones devuelve el mismo estado', () => {
    const s = base();
    expect(applyOutbox(s, [], 'w1')).toBe(s);
  });
});

describe('PIN y sesiones', () => {
  it('verifica el PIN correcto y rechaza el incorrecto', async () => {
    const h = await hashPin('1234');
    expect(await verifyPin('1234', h)).toBe(true);
    expect(await verifyPin('1235', h)).toBe(false);
    expect(h).not.toContain('1234');
  });
  it('el mismo PIN genera hashes distintos (sal aleatoria)', async () => {
    expect(await hashPin('1234')).not.toBe(await hashPin('1234'));
  });
  it('token válido, manipulado y vencido', async () => {
    const secret = 'secreto-de-prueba-123456';
    const t = await signToken(secret, 'u1', 1000);
    expect((await verifyToken(secret, t, 2000))?.id).toBe('u1');
    expect(await verifyToken('otro-secreto-123456789', t, 2000)).toBeNull();
    const [b, s] = t.split('.');
    expect(await verifyToken(secret, `${btoa('{"id":"admin","exp":99999999999999}')}.${s}`, 2000)).toBeNull();
    expect(await verifyToken(secret, `${b}x.${s}`, 2000)).toBeNull();
    expect(await verifyToken(secret, t, 1000 + 13 * 3600 * 1000)).toBeNull();
  });
});

describe('menú', () => {
  it('el menú de ejemplo es válido', () => {
    expect(menuSchema.safeParse(menuJson).success).toBe(true);
  });
  it('rechaza ids de platillo repetidos', () => {
    const bad = structuredClone(menuJson) as typeof menuJson;
    bad.categories[1]!.items[0]!.id = bad.categories[0]!.items[0]!.id;
    expect(menuSchema.safeParse(bad).success).toBe(false);
  });
  it('rechaza precios negativos', () => {
    const bad = structuredClone(menuJson) as typeof menuJson;
    bad.categories[0]!.items[0]!.price = -1;
    expect(menuSchema.safeParse(bad).success).toBe(false);
  });
});
