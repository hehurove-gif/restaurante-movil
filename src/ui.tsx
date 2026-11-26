import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { ItemStatus } from '@shared/types';
import { STATUS_LABEL } from '@shared/logic';

type Tone = 'primary' | 'ghost' | 'danger' | 'ok';
const TONES: Record<Tone, string> = {
  primary: 'bg-primary text-on-primary',
  ghost: 'bg-surface-2 text-fg border border-line',
  danger: 'bg-bad/15 text-bad border border-bad/40',
  ok: 'bg-ok/15 text-ok border border-ok/40',
};

export function Button({ tone = 'primary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      {...p}
      className={`min-h-12 rounded-xl px-4 font-semibold transition-opacity active:opacity-70 disabled:opacity-40 ${TONES[tone]} ${className}`}
    />
  );
}

const STATUS_STYLE: Record<ItemStatus, string> = {
  pedido: 'bg-warn/15 text-warn',
  preparando: 'bg-primary/15 text-primary',
  listo: 'bg-ok/15 text-ok',
  entregado: 'bg-surface-2 text-muted',
  cancelado: 'bg-bad/15 text-bad line-through',
};
export function StatusChip({ status }: { status: ItemStatus }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm text-muted">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}

export function Credit() {
  return (
    <footer className="py-4 text-center text-xs text-muted">
      Developed by{' '}
      <a href="https://hetor.hehurove.workers.dev/es" target="_blank" rel="noopener noreferrer" className="font-semibold underline">
        Hetor
      </a>
    </footer>
  );
}

export const inputClass = 'min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-fg outline-none focus:border-primary';
