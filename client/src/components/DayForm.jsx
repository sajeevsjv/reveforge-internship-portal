import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { toInputDate, todayInput, internshipName } from '../utils/format';

/** Create / edit an internship day. `onSubmit(body)` must return a promise. */
export default function DayForm({ initial, onSubmit, onCancel, submitLabel = 'Save', marksEntered = false }) {
  const [form, setForm] = useState(() => ({
    date: toInputDate(initial?.date) || '',
    capacity: initial?.capacity ?? 30,
    aptitude: initial?.maxMarks?.aptitude ?? 20,
    gd: initial?.maxMarks?.gd ?? 15,
    hr: initial?.maxMarks?.hr ?? 15,
    notes: initial?.notes || '',
    evaluators: (initial?.evaluators || []).map((e) => e._id || e),
  }));
  const { data: evaluatorList } = useQuery({
    queryKey: ['users', 'evaluators'],
    queryFn: () => api.get('/users?role=evaluator&active=true').then((r) => r.data.items),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const total = Number(form.aptitude || 0) + Number(form.gd || 0) + Number(form.hr || 0);
  const maxChanged = ['aptitude', 'gd', 'hr'].some((k) => Number(form[k]) !== Number(initial?.maxMarks?.[k]));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const body = {
      date: form.date,
      capacity: Number(form.capacity),
      notes: form.notes,
      evaluators: form.evaluators,
    };
    body.maxMarks = { aptitude: Number(form.aptitude), gd: Number(form.gd), hr: Number(form.hr) };
    try {
      await onSubmit(body);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card mb-6 p-6">
      {error && <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      <div className="grid gap-4 md:grid-cols-4">
        <div>
          <label className="label">Date</label>
          <input type="date" className="input" required min={initial ? undefined : todayInput()} value={form.date} onChange={set('date')} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Internship name (from the date)</label>
          <div className="input bg-slate-50 text-slate-600">{form.date ? internshipName(form.date) : 'Pick a date'}</div>
        </div>
        <div>
          <label className="label">Seats (capacity)</label>
          <input type="number" min="1" className="input" required value={form.capacity} onChange={set('capacity')} />
        </div>
        <div>
          <label className="label">Max marks: Aptitude & Logical</label>
          <input type="number" min="1" className="input" required value={form.aptitude} onChange={set('aptitude')} />
        </div>
        <div>
          <label className="label">Max marks: Group Discussion</label>
          <input type="number" min="1" className="input" required value={form.gd} onChange={set('gd')} />
        </div>
        <div>
          <label className="label">Max marks: HR Interview</label>
          <input type="number" min="1" className="input" required value={form.hr} onChange={set('hr')} />
        </div>
        <div className="md:col-span-4">
          <label className="label">Evaluators for this day (they can enter marks)</label>
          {evaluatorList?.length ? (
            <div className="flex flex-wrap gap-2">
              {evaluatorList.map((u) => {
                const on = form.evaluators.includes(u._id);
                return (
                  <button
                    type="button"
                    key={u._id}
                    onClick={() => setForm({ ...form, evaluators: on ? form.evaluators.filter((x) => x !== u._id) : [...form.evaluators, u._id] })}
                    className={`rounded-full px-3 py-1 text-sm ring-1 ring-inset ${on ? 'bg-violet-700 text-white ring-violet-700' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'}`}
                  >
                    {on ? '✓ ' : ''}{u.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-400">No evaluator accounts yet. Add them under Users. Admins can always enter marks.</p>
          )}
        </div>
        <div className="md:col-span-4">
          <label className="label">Notes (optional)</label>
          <input className="input" value={form.notes} onChange={set('notes')} placeholder="e.g. Reporting time 9:30 am, bring ID card" />
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Total marks: <b>{total}</b>
        {marksEntered && maxChanged && (
          <span className="ml-1 text-amber-700">
            · Marks are already entered: every student's total and score will be recalculated out of {total}.
          </span>
        )}
      </p>
      <div className="mt-5 flex gap-2">
        <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
