import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import PageHeader from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';

export default function Account() {
  const { user } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (form.newPassword !== form.confirm) return setMsg({ ok: false, text: 'New passwords do not match' });
    setBusy(true);
    try {
      await api.patch('/auth/password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setMsg({ ok: true, text: 'Password changed.' });
    } catch (err) {
      setMsg({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="My account" subtitle={`${user?.name} · ${user?.email} · ${user?.role}`} />
      <form className="card max-w-md p-6" onSubmit={submit}>
        <h2 className="mb-4 font-semibold text-slate-900">Change password</h2>
        {msg && <div className={`mb-4 rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</div>}
        {[
          ['currentPassword', 'Current password', 'current-password'],
          ['newPassword', 'New password (min 8 characters)', 'new-password'],
          ['confirm', 'Repeat new password', 'new-password'],
        ].map(([k, label, ac]) => (
          <div key={k} className="mb-4">
            <label className="label">{label}</label>
            <input type="password" className="input" required minLength={k === 'currentPassword' ? 1 : 8} autoComplete={ac}
              value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
          </div>
        ))}
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </>
  );
}
