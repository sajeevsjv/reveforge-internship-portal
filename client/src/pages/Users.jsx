import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import PageHeader from '../components/PageHeader';
import Spinner from '../components/Spinner';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';

const EMPTY = { name: '', email: '', password: '', role: 'evaluator' };

export default function Users() {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState(null);
  const [resetFor, setResetFor] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const { data, isLoading } = useQuery({ queryKey: ['users'], queryFn: () => api.get('/users').then((r) => r.data.items) });
  const done = (text) => {
    setMessage({ tone: 'ok', text });
    qc.invalidateQueries({ queryKey: ['users'] });
  };
  const fail = (err) => setMessage({ tone: 'err', text: errorMessage(err) });

  const create = useMutation({
    mutationFn: (body) => api.post('/users', body),
    onSuccess: () => { setForm(null); done('User created. Share the email and password with them.'); },
    onError: fail,
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }) => api.patch(`/users/${id}`, body),
    onSuccess: (_r, vars) => {
      if (vars.password) { setResetFor(null); setNewPassword(''); }
      if (vars.active === false) setDeactivating(null);
      done(vars.password ? 'Password changed.' : vars.active === false ? 'User deactivated.' : 'User updated.');
    },
    onError: (e) => { setDeactivating(null); fail(e); },
  });

  // What deleting this user would affect, loaded when the popup opens.
  const usage = useQuery({
    queryKey: ['user-usage', deleting?._id],
    queryFn: () => api.get(`/users/${deleting._id}/usage`).then((r) => r.data),
    enabled: Boolean(deleting),
    staleTime: 0,
  });
  const remove = useMutation({
    mutationFn: (u) => api.delete(`/users/${u._id}`),
    onSuccess: (_r, u) => {
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ['days'] });
      qc.invalidateQueries({ queryKey: ['day'] });
      done(`${u.name} was deleted.`);
    },
  });
  const openDelete = (u) => { remove.reset(); setDeleting(u); };

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Admins manage everything. Evaluators can view data and enter marks on the internship days they are assigned to."
        actions={!form && <button className="btn-primary" onClick={() => { setForm(EMPTY); setMessage(null); }}>+ Add user</button>}
      />
      {message && (
        <div className={`mb-4 rounded-lg px-4 py-3 text-sm ${message.tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{message.text}</div>
      )}

      {form && (
        <form className="card mb-6 grid gap-4 p-6 md:grid-cols-5" onSubmit={(e) => { e.preventDefault(); create.mutate(form); }}>
          <div>
            <label className="label">Name</label>
            <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="label">Email (login)</label>
            <input type="email" className="input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="label">Password (min 8 characters)</label>
            <input type="text" className="input" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <div>
            <label className="label">Role</label>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="evaluator">Evaluator</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button className="btn-primary" disabled={create.isPending}>Create</button>
            <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="card overflow-hidden">
        {isLoading ? <Spinner /> : (
          <table className="w-full">
            <thead className="bg-slate-50">
              <tr><th className="th">Name</th><th className="th">Email</th><th className="th">Role</th><th className="th">Status</th><th className="th" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((u) => {
                const self = u._id === me?._id;
                return (
                  <tr key={u._id} className={u.active ? '' : 'text-slate-400'}>
                    <td className="td font-medium">{u.name}{self && <span className="ml-2 text-xs text-slate-400">(you)</span>}</td>
                    <td className="td">{u.email}</td>
                    <td className="td">
                      <select className="input w-auto py-1 text-xs" disabled={self || update.isPending} value={u.role}
                        onChange={(e) => update.mutate({ id: u._id, role: e.target.value })}>
                        <option value="evaluator">Evaluator</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="td">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${u.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        {u.active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="td text-right">
                      {resetFor === u._id ? (
                        <form className="inline-flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); update.mutate({ id: u._id, password: newPassword }); }}>
                          <input className="input w-44 py-1 text-xs" placeholder="New password" minLength={8} required autoComplete="new-password"
                            value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                          <button className="text-xs font-medium text-violet-700 hover:underline">Save</button>
                          <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setResetFor(null)}>Cancel</button>
                        </form>
                      ) : (
                        <span className="space-x-3 text-xs">
                          {!self && <button className="text-violet-700 hover:underline" onClick={() => { setResetFor(u._id); setNewPassword(''); }}>Reset password</button>}
                          {!self && (
                            <button className={u.active ? 'font-medium text-amber-700 hover:underline' : 'font-medium text-emerald-700 hover:underline'} onClick={() => (u.active ? setDeactivating(u) : update.mutate({ id: u._id, active: true }))}>
                              {u.active ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                          {!self && <button className="link-danger font-medium" onClick={() => openDelete(u)}>Delete</button>}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(deactivating)}
        danger
        busy={update.isPending}
        title={`Deactivate ${deactivating?.name ?? ''}?`}
        confirmLabel="Deactivate"
        onConfirm={() => update.mutate({ id: deactivating._id, active: false })}
        onCancel={() => setDeactivating(null)}
      >
        <p>{deactivating?.name} ({deactivating?.email}) will lose access right away and won't be able to sign in until you activate the account again.</p>
        <p className="mt-2">Their past attendance and marks stay as they are.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(deleting)}
        danger
        busy={remove.isPending}
        title={`Delete ${deleting?.name ?? ''}?`}
        confirmLabel="Delete user"
        confirmDisabled={usage.isLoading}
        onConfirm={() => remove.mutate(deleting)}
        onCancel={() => setDeleting(null)}
      >
        <p>
          <span className="font-medium text-ink">{deleting?.name}</span> ({deleting?.email}, {deleting?.role}) will be removed
          permanently and won't be able to sign in.
        </p>
        {usage.isLoading && <p className="mt-3 text-xs text-slate-400">Checking their activity…</p>}
        {usage.data && (usage.data.days > 0 || usage.data.studentsMarked > 0) && (
          <ul className="mt-3 list-disc space-y-1 rounded-lg bg-amber-50 py-2 pl-8 pr-3 text-xs text-amber-900">
            {usage.data.days > 0 && (
              <li>
                Removed as evaluator from {usage.data.days} internship{usage.data.days === 1 ? '' : 's'}
                {usage.data.upcomingDays > 0 && ` (${usage.data.upcomingDays} not completed yet)`}.
              </li>
            )}
            {usage.data.studentsMarked > 0 && (
              <li>
                Marks they entered for {usage.data.studentsMarked} student{usage.data.studentsMarked === 1 ? '' : 's'} are kept, but
                scorecards will no longer show them as the evaluator.
              </li>
            )}
          </ul>
        )}
        {usage.data && deleting?.active && (usage.data.days > 0 || usage.data.studentsMarked > 0) && (
          <p className="mt-3 text-xs">
            To keep their name on past records, {' '}
            <button type="button" className="font-medium text-violet-700 hover:underline"
              onClick={() => { const u = deleting; setDeleting(null); setDeactivating(u); }}>
              deactivate them instead
            </button>.
          </p>
        )}
        <p className="mt-3 font-medium text-red-700">This can't be undone.</p>
        {remove.isError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-700">{errorMessage(remove.error)}</p>}
        {usage.isError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-700">{errorMessage(usage.error)}</p>}
      </ConfirmDialog>
    </>
  );
}
