import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { allowedNextStatuses, formatMoney, itemTotalCents, tableTotalCents } from '@shared/logic';
import type { ItemStatus, OrderItem } from '@shared/types';
import { menu } from '@/menu';
import { useApp } from '@/state';
import { Button, inputClass, StatusChip } from '@/ui';

interface CartLine {
  itemId: string;
  name: string;
  priceCents: number;
  station: 'cocina' | 'barra';
  qty: number;
  note: string;
}

export function Table() {
  const { n } = useParams();
  const table = Number(n);
  const nav = useNavigate();
  const { state, user, sendOp, setStatus, pendingIds } = useApp();
  const [adding, setAdding] = useState(false);
  const items = state.items.filter((i) => i.table === table);
  const total = tableTotalCents(state.items, table);
  const owner = state.staff.find((s) => s.id === state.assignments[String(table)]);
  const isOthers = !!owner && owner.id !== user?.id && user?.role === 'waiter';

  if (!Number.isInteger(table) || table < 1 || table > state.tables) return <p className="p-4">Esa mesa no existe. <Link className="text-primary" to="/">Volver</Link></p>;

  function startAdding() {
    if (isOthers && !window.confirm(`La mesa ${table} es de ${owner!.name}. ¿Agregar pedido de todos modos?`)) return;
    setAdding(true);
  }

  function closeAccount() {
    if (!window.confirm(`Cerrar la cuenta de la mesa ${table} (${formatMoney(total)})? Se vacía la mesa.`)) return;
    sendOp({ kind: 'close', table });
    nav('/');
  }

  if (adding) return <AddOrder table={table} onDone={() => setAdding(false)} />;

  return (
    <section className="px-4 pb-32">
      <div className="mb-1 flex items-center gap-3">
        <Link to="/" aria-label="Volver a mesas" className="grid size-11 place-items-center rounded-xl border border-line text-xl">←</Link>
        <div>
          <h1 className="text-2xl font-bold">Mesa {table}</h1>
          <p className="text-sm text-muted">{owner ? `Mesero: ${owner.name}` : 'Sin mesero asignado'}</p>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="mt-10 text-center text-muted">Mesa libre. Toca «Agregar pedido» para empezar.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((it) => (
            <ItemRow key={it.id} item={it} pending={pendingIds.has(it.id)} role={user!.role} onStatus={(s) => setStatus(it.id, s)} />
          ))}
        </ul>
      )}
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-bg/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">Total</p>
            <p className="text-xl font-bold">{formatMoney(total)}</p>
          </div>
          {items.length > 0 && <Button tone="ghost" onClick={closeAccount}>Cerrar cuenta</Button>}
          <Button onClick={startAdding}>Agregar pedido</Button>
        </div>
      </div>
    </section>
  );
}

function ItemRow({ item, pending, role, onStatus }: { item: OrderItem; pending: boolean; role: 'admin' | 'waiter' | 'kitchen'; onStatus: (s: ItemStatus) => void }) {
  const next = allowedNextStatuses(item.status, role === 'kitchen' ? 'waiter' : role).filter((s) => s === 'entregado' || s === 'cancelado');
  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`font-semibold ${item.status === 'cancelado' ? 'text-muted line-through' : ''}`}>
            {item.qty} × {item.name}
          </p>
          {item.note && <p className="text-sm text-muted">“{item.note}”</p>}
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold">{formatMoney(itemTotalCents(item))}</p>
          <StatusChip status={item.status} />
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        {pending && <span className="text-xs text-warn">Pendiente de enviar…</span>}
        {next.map((s) => (
          <Button key={s} tone={s === 'entregado' ? 'ok' : 'danger'} className="ml-auto min-h-10 text-sm" onClick={() => onStatus(s)}>
            {s === 'entregado' ? 'Marcar entregado' : 'Cancelar'}
          </Button>
        ))}
      </div>
    </li>
  );
}

function AddOrder({ table, onDone }: { table: number; onDone: () => void }) {
  const { sendOp } = useApp();
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [cat, setCat] = useState(menu.categories[0]!.id);
  const category = menu.categories.find((c) => c.id === cat)!;
  const lines = useMemo(() => Object.values(cart), [cart]);
  const total = lines.reduce((s, l) => s + l.priceCents * l.qty, 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);

  const change = (id: string, name: string, price: number, station: 'cocina' | 'barra', delta: number) =>
    setCart((c) => {
      const cur = c[id];
      const qty = (cur?.qty ?? 0) + delta;
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = { itemId: id, name, priceCents: Math.round(price * 100), station, qty: Math.min(qty, 50), note: cur?.note ?? '' };
      return next;
    });

  function send() {
    sendOp({
      kind: 'add',
      items: lines.map((l) => ({ id: crypto.randomUUID(), table, name: l.name, priceCents: l.priceCents, qty: l.qty, note: l.note.trim(), station: l.station })),
    });
    onDone();
  }

  return (
    <section className="pb-36">
      <div className="sticky top-0 z-10 border-b border-line bg-bg/95 px-4 pb-3 pt-2 backdrop-blur">
        <div className="mb-2 flex items-center gap-3">
          <button onClick={onDone} aria-label="Cancelar" className="grid size-11 place-items-center rounded-xl border border-line text-xl">✕</button>
          <h1 className="text-xl font-bold">Pedido · Mesa {table}</h1>
        </div>
        <div className="flex gap-2 overflow-x-auto" role="tablist">
          {menu.categories.map((c) => (
            <button key={c.id} role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${cat === c.id ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted'}`}>
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <ul className="space-y-2 px-4 pt-3">
        {category.items.map((it) => {
          const qty = cart[it.id]?.qty ?? 0;
          return (
            <li key={it.id} className={`rounded-xl border border-line bg-surface p-3 ${it.available ? '' : 'opacity-50'}`}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{it.name}</p>
                  {it.description && <p className="text-sm text-muted">{it.description}</p>}
                  <p className="mt-0.5 text-sm font-semibold text-primary">{formatMoney(it.price * 100)}{!it.available && <span className="ml-2 text-bad">Agotado</span>}</p>
                </div>
                {it.available && (
                  <div className="flex items-center gap-2">
                    {qty > 0 && (
                      <>
                        <button aria-label={`Quitar ${it.name}`} onClick={() => change(it.id, it.name, it.price, category.station, -1)} className="grid size-11 place-items-center rounded-xl bg-surface-2 text-xl">−</button>
                        <span className="w-6 text-center font-bold">{qty}</span>
                      </>
                    )}
                    <button aria-label={`Agregar ${it.name}`} onClick={() => change(it.id, it.name, it.price, category.station, 1)} className="grid size-11 place-items-center rounded-xl bg-primary text-xl text-on-primary">+</button>
                  </div>
                )}
              </div>
              {qty > 0 && (
                <input className={`${inputClass} mt-2 min-h-10 text-sm`} placeholder="Nota (ej. sin cebolla)" maxLength={140} value={cart[it.id]!.note} onChange={(e) => setCart((c) => ({ ...c, [it.id]: { ...c[it.id]!, note: e.target.value } }))} />
              )}
            </li>
          );
        })}
      </ul>
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-bg/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="flex-1">
            <p className="text-xs text-muted">{count} {count === 1 ? 'artículo' : 'artículos'}</p>
            <p className="text-xl font-bold">{formatMoney(total)}</p>
          </div>
          <Button onClick={send} disabled={count === 0}>Enviar pedido</Button>
        </div>
      </div>
    </section>
  );
}
