import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from '@/state';
import { Login } from '@/pages/Login';
import { Tables } from '@/pages/Tables';
import { Table } from '@/pages/Table';
import { Kitchen } from '@/pages/Kitchen';
import { Admin } from '@/pages/Admin';
import { Credit } from '@/ui';

function Shell() {
  const { user, booting, logout, online, pending, notice, clearNotice } = useApp();
  if (booting) return <p className="p-6 text-muted">Cargando…</p>;
  if (!user) return <Login />;

  const links = [
    user.role !== 'kitchen' && ['/', 'Mesas'],
    user.role !== 'waiter' && ['/cocina', 'Cocina'],
    user.role === 'admin' && ['/admin', 'Admin'],
  ].filter(Boolean) as [string, string][];
  const home = user.role === 'kitchen' ? '/cocina' : '/';

  return (
    <div className="mx-auto min-h-dvh max-w-3xl">
      <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-bg/95 px-4 py-2 backdrop-blur">
        <nav className="flex flex-1 gap-1" aria-label="Principal">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-surface-2 text-fg' : 'text-muted'}`}>
              {label}
            </NavLink>
          ))}
        </nav>
        <span role="status" className={`rounded-full px-2.5 py-1 text-xs font-semibold ${online ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn'}`}>
          {online ? (pending > 0 ? `Enviando ${pending}…` : 'En línea') : `Sin conexión${pending > 0 ? ` · ${pending} por enviar` : ''}`}
        </span>
        <button onClick={logout} className="rounded-lg px-2 py-2 text-sm text-muted" aria-label={`Salir (${user.name})`}>{user.name} · Salir</button>
      </header>
      {notice && (
        <div role="alert" className="m-4 flex items-start justify-between gap-3 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm text-warn">
          <span>{notice}</span>
          <button onClick={clearNotice} aria-label="Cerrar aviso">✕</button>
        </div>
      )}
      <main className="pt-4">
        <Routes>
          <Route path="/" element={user.role === 'kitchen' ? <Navigate to="/cocina" replace /> : <Tables />} />
          <Route path="/mesa/:n" element={user.role === 'kitchen' ? <Navigate to="/cocina" replace /> : <Table />} />
          <Route path="/cocina" element={user.role === 'waiter' ? <Navigate to="/" replace /> : <Kitchen />} />
          <Route path="/admin" element={user.role === 'admin' ? <Admin /> : <Navigate to={home} replace />} />
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </main>
      <Credit />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </AppProvider>
  );
}
