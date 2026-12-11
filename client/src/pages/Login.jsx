import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/client';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(form.email, form.password);
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f7f5ff] p-4">
      {/* soft brand glows, like the Reveforge posts */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-violet-400/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-brand-pink/25 blur-3xl" />
      <div className="pointer-events-none absolute right-1/4 top-10 h-64 w-64 rounded-full bg-brand-blue/25 blur-3xl" />

      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/brand/reveforge-logo.png" alt="Reveforge — Learn. Build. Launch." className="h-14 w-auto" />
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">Internship Portal</p>
        </div>

        <form onSubmit={submit} className="rounded-2xl border border-white bg-white/90 p-7 shadow-xl shadow-violet-900/10 backdrop-blur">
          <h1 className="text-lg font-semibold">Welcome back</h1>
          <p className="mb-5 mt-1 text-sm text-slate-500">Sign in to manage internships and assessments.</p>
          {error && <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" className="input mb-4" autoComplete="username" required autoFocus value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" className="input mb-6" autoComplete="current-password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <button className="btn-primary bg-brand-gradient w-full py-2.5 hover:opacity-95" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="mt-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} Reveforge · Learn. Build. Launch.</p>
      </div>
    </div>
  );
}
