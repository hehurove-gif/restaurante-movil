import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { useApp } from '@/state';
import { Button, Credit, Field, inputClass } from '@/ui';

export function Login() {
  const { login, setup } = useApp();
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needed: boolean }>('GET', '/api/setup')
      .then((r) => setNeedsSetup(r.needed))
      .catch(() => setNeedsSetup(false));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await (needsSetup ? setup(name, pin) : login(name, pin));
    } catch (err) {
      setError(err instanceof ApiError ? (err.status === 0 ? 'Sin conexión con el servidor' : err.message) : 'Error inesperado');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <h1 className="text-3xl font-bold">Comanda</h1>
      <p className="mt-1 text-muted">{needsSetup ? 'Primera vez: crea la cuenta del administrador.' : 'Entra con tu nombre y tu PIN.'}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <Field label={needsSetup ? 'Nombre del administrador' : 'Nombre'}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoCapitalize="words" required />
        </Field>
        <Field label={needsSetup ? 'PIN nuevo (4 a 6 dígitos)' : 'PIN'}>
          <input className={inputClass} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} type="password" inputMode="numeric" maxLength={6} autoComplete="current-password" required />
        </Field>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy || needsSetup === null}>
          {busy ? 'Entrando…' : needsSetup ? 'Crear administrador' : 'Entrar'}
        </Button>
      </form>
      <Credit />
    </main>
  );
}
