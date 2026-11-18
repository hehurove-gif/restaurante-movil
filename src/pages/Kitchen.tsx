import { useEffect, useMemo, useState } from 'react';
import type { OrderItem, Station } from '@shared/types';
import { useApp } from '@/state';
import { Button } from '@/ui';

const minutes = (since: number, now: number) => Math.max(0, Math.floor((now - since) / 60000));

export function Kitchen() {
  const { state, setStatus } = useApp();
  const [station, setStation] = useState<Station | 'todo'>('todo');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const open = useMemo(
    () => state.items.filter((i) => (i.status === 'pedido' || i.status === 'preparando') && (station === 'todo' || i.station === station)),
    [state.items, station],
  );
  const ready = useMemo(
    () => state.items.filter((i) => i.status === 'listo' && (station === 'todo' || i.station === station)),
    [state.items, station],
  );

  const byTable = (items: OrderItem[]) => {
    const map = new Map<number, OrderItem[]>();
    for (const i of items) map.set(i.table, [...(map.get(i.table) ?? []), i]);
    return [...map.entries()].sort((a, b) => Math.min(...a[1].map((i) => i.createdAt)) - Math.min(...b[1].map((i) => i.createdAt)));
  };

  return (
    <section className="px-4 pb-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Cocina</h1>
        <div className="flex rounded-xl border border-line p-1 text-sm" role="group" aria-label="Estación">
          {(['todo', 'cocina', 'barra'] as const).map((s) => (
            <button key={s} onClick={() => setStation(s)} aria-pressed={station === s} className={`rounded-lg px-3 py-1.5 font-medium capitalize ${station === s ? 'bg-primary text-on-primary' : 'text-muted'}`}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {open.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-6 text-center text-muted">Sin pedidos pendientes 🎉</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {byTable(open).map(([table, items]) => {
            const oldest = Math.min(...items.map((i) => i.createdAt));
            const late = minutes(oldest, now) >= 15;
            return (
              <li key={table} className={`rounded-2xl border bg-surface p-4 ${late ? 'border-bad' : 'border-line'}`}>
                <div className="mb-2 flex items-baseline justify-between">
                  <h2 className="text-xl font-bold">Mesa {table}</h2>
                  <span className={`text-sm font-semibold ${late ? 'text-bad' : 'text-muted'}`}>hace {minutes(oldest, now)} min</span>
                </div>
                <ul className="space-y-3">
                  {items.map((i) => (
                    <li key={i.id} className="border-t border-line pt-3 first:border-0 first:pt-0">
                      <p className="font-semibold">
                        {i.qty} × {i.name} <span className="text-xs font-normal text-muted">({i.station})</span>
                      </p>
                      {i.note && <p className="text-sm font-semibold text-warn">“{i.note}”</p>}
                      <div className="mt-2 flex gap-2">
                        {i.status === 'pedido' && <Button tone="ghost" className="min-h-11 flex-1" onClick={() => setStatus(i.id, 'preparando')}>Preparar</Button>}
                        <Button tone="ok" className="min-h-11 flex-1" onClick={() => setStatus(i.id, 'listo')}>Listo</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}

      {ready.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 text-lg font-bold text-ok">Listos para entregar</h2>
          <ul className="flex flex-wrap gap-2">
            {byTable(ready).map(([table, items]) => (
              <li key={table} className="rounded-xl border border-ok/40 bg-ok/10 px-3 py-2 text-sm">
                <strong>Mesa {table}</strong>: {items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
