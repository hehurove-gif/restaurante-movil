import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatMoney, tableSummary } from '@shared/logic';
import { useApp } from '@/state';

export function Tables() {
  const { state, user, loaded } = useApp();
  const [onlyMine, setOnlyMine] = useState(false);
  const nameOf = (id?: string) => state.staff.find((s) => s.id === id)?.name;
  const list = Array.from({ length: state.tables }, (_, i) => i + 1).filter((t) => !onlyMine || state.assignments[String(t)] === user?.id);
  const mineCount = Object.values(state.assignments).filter((w) => w === user?.id).length;

  return (
    <section className="px-4 pb-8">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Mesas</h1>
        <div className="flex rounded-xl border border-line p-1 text-sm" role="group" aria-label="Filtro">
          {[
            [false, 'Todas'],
            [true, `Mías (${mineCount})`],
          ].map(([v, label]) => (
            <button key={String(label)} onClick={() => setOnlyMine(v as boolean)} aria-pressed={onlyMine === v} className={`rounded-lg px-3 py-1.5 font-medium ${onlyMine === v ? 'bg-primary text-on-primary' : 'text-muted'}`}>
              {label as string}
            </button>
          ))}
        </div>
      </div>
      {!loaded && <p className="text-muted">Cargando…</p>}
      <ul className="grid grid-cols-2 gap-3">
        {list.map((t) => {
          const sum = tableSummary(state.items, t);
          const waiterId = state.assignments[String(t)];
          const mine = waiterId === user?.id;
          return (
            <li key={t}>
              <Link to={`/mesa/${t}`} className={`block rounded-2xl border bg-surface p-4 active:opacity-70 ${mine ? 'border-primary ring-1 ring-primary' : 'border-line'}`}>
                <div className="flex items-start justify-between">
                  <span className="text-3xl font-bold">{t}</span>
                  {mine && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-on-primary">Tuya</span>}
                </div>
                <p className="mt-1 truncate text-sm text-muted">{waiterId ? nameOf(waiterId) ?? '—' : 'Sin mesero'}</p>
                <div className="mt-3 min-h-10 text-sm">
                  {sum.count === 0 ? (
                    <span className="text-muted">Libre</span>
                  ) : (
                    <>
                      <p className="font-semibold">{formatMoney(sum.total)}</p>
                      <p className="text-muted">
                        {sum.count} {sum.count === 1 ? 'artículo' : 'artículos'}
                        {sum.ready > 0 && <span className="ml-1 font-semibold text-ok">· {sum.ready} listo{sum.ready > 1 ? 's' : ''}</span>}
                      </p>
                    </>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
