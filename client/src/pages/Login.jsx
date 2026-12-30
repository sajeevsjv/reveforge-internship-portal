import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/client';

// "Split story" login: a violet brand panel beside the form on desktop,
// a violet header above a form sheet on phones. Only the Reveforge team signs in here.
const FIELD =
  'h-12 w-full rounded-xl border border-[#d6d2ea] bg-[#faf9ff] px-3.5 text-[15px] text-ink outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:ring-4 focus:ring-violet-100';

const WORDS = [
  ['LEARN.', 'border-[#a184fd]/70 text-[#c9bcff]'],
  ['BUILD.', 'border-[#94acff]/70 text-[#c3d0ff]'],
  ['LAUNCH.', 'border-[#f47aa2]/70 text-[#fbb9cf]'],
];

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
    <div className="flex min-h-screen flex-col bg-white text-ink md:flex-row">
      {/* Brand panel */}
      <section className="relative flex flex-col justify-between gap-10 overflow-hidden bg-[linear-gradient(160deg,#44249a_0%,#26145f_70%)] px-6 pb-14 pt-10 text-white md:min-h-screen md:w-[55%] md:max-w-[760px] md:px-16 md:py-14">
        <img src="/brand/reveforge-mark.png" alt="" aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 opacity-35 md:-bottom-24 md:-right-28 md:h-[520px] md:w-[520px]" />
        <div aria-hidden="true"
          className="pointer-events-none absolute -left-32 top-40 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(244,122,162,0.35),rgba(244,122,162,0)_70%)]" />

        <div className="relative flex items-center gap-3">
          <img src="/brand/reveforge-mark.png" alt="" className="h-8 w-8 md:h-10 md:w-10" />
          <span className="text-xl font-bold tracking-tight md:text-[22px]">reveforge</span>
          <span className="ml-2 hidden rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] sm:inline">Internship Portal</span>
        </div>

        <div className="relative flex max-w-[572px] flex-col gap-4 md:gap-6">
          <h2 className="text-[34px] text-white font-extrabold leading-[1.08] tracking-[-0.03em] md:text-4xl xl:text-5xl xl:leading-[1.05]">
            Our internship days,<br />
            <span className="text-[#f7a8c4]">all in one place.</span>
          </h2>
          <p className="hidden max-w-120 text-pretty text-[17px] leading-relaxed text-[#ddd5ff] md:block">
            We call students, run each day, score every round and send scorecards from here.
          </p>
          <div className="flex flex-wrap gap-2.5">
            {WORDS.map(([word, cls]) => (
              <span key={word} className={`rounded-full border px-3 py-1.5 text-[11px] font-bold tracking-[0.14em] md:px-3.5 md:py-2 md:text-[13px] ${cls}`}>{word}</span>
            ))}
          </div>
        </div>

        <p className="relative hidden text-[13px] text-[#b9aee8] md:block">Reveforge team workspace · Edappal</p>
      </section>

      {/* Form */}
      <section className="relative -mt-6 flex flex-1 flex-col items-center justify-start rounded-t-3xl bg-white px-6 py-8 md:mt-0 md:justify-center md:rounded-none md:p-12">
        <form onSubmit={submit} className="flex w-full max-w-[380px] flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="text-[26px] font-extrabold tracking-tight md:text-[30px]">Sign in</h1>
            <p className="text-[15px] text-[#55527a]">Welcome back, team.</p>
          </div>

          {error && <div role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</div>}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-[13px] font-semibold">Email</label>
            <input id="email" type="email" className={FIELD} placeholder="you@reveforge.com" autoComplete="username" required autoFocus
              value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="password" className="text-[13px] font-semibold">Password</label>
            <input id="password" type="password" className={FIELD} placeholder="Your password" autoComplete="current-password" required
              value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>

          <button disabled={busy}
            className="h-[50px] rounded-xl bg-violet-600 text-[15px] font-semibold text-white shadow-[0_10px_24px_rgba(120,70,251,0.28)] transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:opacity-70">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="text-[13px] text-[#5f5a8a]">Trouble signing in? Ask an admin to reset your access.</p>
        </form>

        <p className="mt-10 text-center text-xs text-[#5f5a8a] md:hidden">© {new Date().getFullYear()} Reveforge · Edappal</p>
      </section>
    </div>
  );
}
