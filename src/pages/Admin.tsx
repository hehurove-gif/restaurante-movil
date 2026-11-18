import { useState, type FormEvent } from 'react';
import { distributionCounts } from '@shared/logic';
import { roles, type Role } from '@shared/types';
import { api, ApiError } from '@/lib/api';
import { useApp } from '@/state';
import { Button, Field, inputClass } from '@/ui';

const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador', waiter: 'Mesero', kitchen: 'Cocina' };

export function Admin() {
  const { state, user, refresh } = useApp();
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<Role>('waiter');
  const waiters = state.staff.filter((s) => s.role === 'waiter');

  async function run(fn: () => Promise<unknown>) {
    setError('');
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error inesperado');
    }
  }

  const add = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('POST', '/api/staff', { name, pin, role });
      setName('');
      setPin('');
    });
  };

  return (
    <section className="space-y-8 px-4 pb-10">
      <h1 className="text-2xl font-bold">Administración</h1>
      {error && <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">{error}</p>}

      <div>
        <h2 className="mb-2 text-lg font-bold">Personal</h2>
        <ul className="space-y-2">
          {state.staff.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{s.name}{s.id === user?.id && ' (tú)'}</p>
                <p className="text-sm text-muted">{ROLE_LABEL[s.role]}</p>
              </div>
              <Button tone="ghost" className="min-h-10 text-sm" onClick={() => {
                const p = window.prompt(`Nuevo PIN para ${s.name} (4 a 6 dígitos)`);
                if (p) run(() => api('POST', `/api/staff/${s.id}/pin`, { pin: p }));
              }}>PIN</Button>
              {s.id !== user?.id && (
                <Button tone="danger" className="min-h-10 text-sm" onClick={() => window.confirm(`¿Desactivar a ${s.name}?`) && run(() => api('DELETE', `/api/staff/${s.id}`))}>Quitar</Button>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="mt-3 space-y-3 rounded-xl border border-line bg-surface p-3">
          <p className="font-semibold">Agregar persona</p>
          <Field label="Nombre"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="PIN (4 a 6 dígitos)"><input className={inputClass} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={6} required /></Field>
          <Field label="Rol">
            <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
          <Button type="submit" className="w-full">Agregar</Button>
        </form>
      </div>

      <div>
        <h2 className="mb-2 text-lg font-bold">Mesas</h2>
        <div className="mb-3 flex items-end gap-3">
          <Field label="Cantidad de mesas">
            <input className={`${inputClass} w-28`} type="number" min={1} max={60} defaultValue={state.tables} key={state.tables}
              onBlur={(e) => { const n = Number(e.target.value); if (n && n !== state.tables) run(() => api('PUT', '/api/settings/tables', { tables: n })); }} />
          </Field>
          <Button tone="ghost" disabled={waiters.length === 0} onClick={() => run(() => api('POST', '/api/assignments/auto'))}>
            Repartir entre {waiters.length} ({distributionCounts(state.tables, waiters.length).join(', ') || '—'})
          </Button>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {Array.from({ length: state.tables }, (_, i) => i + 1).map((t) => (
            <li key={t} className="rounded-xl border border-line bg-surface p-2">
              <label className="text-sm text-muted">Mesa {t}
                <select className={`${inputClass} mt-1 min-h-10 text-sm`} value={state.assignments[String(t)] ?? ''}
                  onChange={(e) => run(() => api('PUT', '/api/assignments', { assignments: { [t]: e.target.value || null } }))}>
                  <option value="">Sin mesero</option>
                  {state.staff.filter((s) => s.role !== 'kitchen').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
