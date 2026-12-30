import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { formatDay } from '../utils/format';
import { AVAILABILITY, CALL_STATUS, NEEDS_FOLLOW_UP, Chip, toLocalInput, tomorrowAt10 } from './callLabels';

// Quick follow-up times: one tap instead of typing a date.
const at10 = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
};
const inHours = (h) => toLocalInput(new Date(Date.now() + h * 3_600_000));
const PRESETS = [
  ['In 2 hours', () => inHours(2)],
  ['Tomorrow 10 am', () => at10(1)],
  ['In 3 days', () => at10(3)],
  ['Next week', () => at10(7)],
];

export const CALL_QUERY_KEYS = ['student-calls', 'students', 'day-available', 'day-warnings', 'warnings', 'report', 'calls-overview'];

/**
 * Inline editor for a logged call: lead status (call result + availability), comment and follow-up.
 * Saves with PATCH /calls/:id.
 */
export default function CallEditor({ call, onDone }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(() => ({
    status: call.status,
    availability: call.availability || '',
    remarks: call.remarks || '',
    followUpAt: call.followUpAt ? toLocalInput(new Date(call.followUpAt)) : '',
    followUpRemarks: call.followUpRemarks || '',
  }));
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const final = form.status === 'wrong_number' || ['available', 'not_available'].includes(form.availability);
  const needsFollowUp = !final && (NEEDS_FOLLOW_UP.includes(form.status) || form.availability === 'not_sure' || form.status === 'answered');
  const pickStatus = (status) => setForm((f) => ({
    ...f,
    status,
    availability: status === 'answered' ? f.availability : '',
    followUpAt: f.followUpAt || (NEEDS_FOLLOW_UP.includes(status) ? tomorrowAt10() : ''),
  }));
  const pickAvailability = (availability) => setForm((f) => ({
    ...f,
    availability,
    followUpAt: availability === 'not_sure' ? (f.followUpAt || tomorrowAt10()) : f.followUpAt,
  }));

  const save = useMutation({
    mutationFn: (body) => api.patch(`/calls/${call._id}`, body).then((r) => r.data),
    onSuccess: () => {
      CALL_QUERY_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onDone();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = (e) => {
    e.preventDefault();
    setError('');
    if (form.status === 'answered' && !form.availability) {
      setError('Choose whether the student can come on this date.');
      return;
    }
    save.mutate({
      status: form.status,
      availability: form.status === 'answered' ? form.availability : undefined,
      remarks: form.remarks,
      followUpAt: needsFollowUp && form.followUpAt ? new Date(form.followUpAt).toISOString() : '',
      followUpRemarks: needsFollowUp ? form.followUpRemarks : '',
    });
  };

  const dayLabel = call.day?.date ? formatDay(call.day.date) : 'this date';
  return (
    <form onSubmit={submit} className="mt-3 space-y-4 rounded-xl border border-violet-200 bg-violet-50/40 p-4">
      <div>
        <div className="label">Lead status: what happened on the call?</div>
        <div className="flex flex-wrap gap-2">
          <Chip tone="green" active={form.status === 'answered'} onClick={() => pickStatus('answered')}>📞 Answered</Chip>
          {['not_answered', 'busy', 'switched_off', 'call_back', 'wrong_number'].map((k) => (
            <Chip key={k} tone={k === 'wrong_number' ? 'red' : 'amber'} active={form.status === k} onClick={() => pickStatus(k)}>{CALL_STATUS[k].label}</Chip>
          ))}
        </div>
      </div>

      {form.status === 'answered' && (
        <div>
          <div className="label">Can they come on {dayLabel}?</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(AVAILABILITY).map(([k, a]) => (
              <Chip key={k} tone={k === 'available' ? 'green' : k === 'not_available' ? 'red' : 'amber'} active={form.availability === k} onClick={() => pickAvailability(k)}>
                {a.icon} {a.label}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div>
        <label className="label" htmlFor={`cmt-${call._id}`}>Comment</label>
        <textarea id={`cmt-${call._id}`} rows={3} maxLength={1000} className="input resize-y bg-white" placeholder="What the student said, anything worth noting"
          value={form.remarks} onChange={(e) => set('remarks', e.target.value)} />
      </div>

      {needsFollowUp ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-semibold text-amber-900" htmlFor={`fu-${call._id}`}>Follow-up date</label>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map(([label, fn]) => (
                <button key={label} type="button" onClick={() => set('followUpAt', fn())}
                  className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100">
                  {label}
                </button>
              ))}
              {form.followUpAt && (
                <button type="button" onClick={() => set('followUpAt', '')} className="rounded-full px-2.5 py-1 text-xs text-slate-500 hover:text-red-600">Clear</button>
              )}
            </div>
          </div>
          <input id={`fu-${call._id}`} type="datetime-local" className="input mt-2 bg-white" value={form.followUpAt} onChange={(e) => set('followUpAt', e.target.value)} />
          {!form.followUpAt && <p className="mt-1 text-xs text-amber-800">No follow-up date: this student will show in “without a follow-up date” warnings.</p>}
          <label className="label mt-3" htmlFor={`fur-${call._id}`}>Follow-up note</label>
          <textarea id={`fur-${call._id}`} rows={2} maxLength={1000} className="input resize-y bg-white" placeholder="What to say or ask on the next call"
            value={form.followUpRemarks} onChange={(e) => set('followUpRemarks', e.target.value)} />
        </div>
      ) : (
        <p className="text-xs text-slate-500">Final answer: no follow-up needed, so any follow-up date is cleared.</p>
      )}

      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-secondary" disabled={save.isPending} onClick={onDone}>Cancel</button>
        <button className="btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  );
}
