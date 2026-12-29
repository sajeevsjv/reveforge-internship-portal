import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { formatDay, formatDateTime } from '../utils/format';
import { AVAILABILITY, CALL_STATUS, NEEDS_FOLLOW_UP, CallOutcome, PhoneLinks } from './callLabels';

const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const tomorrowAt10 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
};
const EMPTY = { status: '', availability: '', remarks: '', followUpAt: '', followUpRemarks: '' };

function Chip({ active, onClick, children, tone = 'violet' }) {
  const on = {
    violet: 'border-violet-600 bg-violet-600 text-white',
    green: 'border-emerald-600 bg-emerald-600 text-white',
    red: 'border-red-600 bg-red-600 text-white',
    amber: 'border-amber-500 bg-amber-500 text-white',
  }[tone];
  return (
    <button type="button" onClick={onClick}
      className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${active ? on : 'border-slate-300 bg-white text-slate-700 hover:border-violet-400 hover:bg-violet-50'}`}>
      {children}
    </button>
  );
}

/**
 * Side panel to record one availability call for a day.
 * Answered → availability; no answer → follow-up set to tomorrow 10 am, so one tap and Save is enough.
 */
export default function LogCallDrawer({ open, student, day, onClose, onSaved, onNext, hasNext }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const panelRef = useRef(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!open) return;
    setForm(EMPTY);
    setError('');
    panelRef.current?.scrollTo(0, 0);
  }, [open, student?._id]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const { data: history } = useQuery({
    queryKey: ['student-calls', student?._id],
    queryFn: () => api.get(`/students/${student._id}/calls`).then((r) => r.data.items),
    enabled: Boolean(open && student?._id),
  });
  const forThisDay = (history || []).filter((c) => String(c.day?._id) === String(day?._id));

  // Follow-up only when the answer isn't final.
  const final = form.status === 'wrong_number' || ['available', 'not_available'].includes(form.availability);
  const needsFollowUp = form.status && !final && (NEEDS_FOLLOW_UP.includes(form.status) || form.availability === 'not_sure');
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
    mutationFn: (body) => api.post(`/days/${day._id}/calls`, body).then((r) => r.data),
    onSuccess: (data, vars) => {
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['student-calls', student._id] });
      qc.invalidateQueries({ queryKey: ['day-available', day._id] });
      qc.invalidateQueries({ queryKey: ['day-warnings', day._id] });
      qc.invalidateQueries({ queryKey: ['warnings'] });
      onSaved?.(data.summary);
      if (vars.next && hasNext) onNext();
      else onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const ready = form.status && (form.status !== 'answered' || form.availability);
  const submit = (next) => {
    setError('');
    if (!ready) {
      setError(form.status ? 'Choose whether the student can come on this date.' : 'Choose what happened on the call.');
      return;
    }
    save.mutate({
      student: student._id,
      status: form.status,
      availability: form.status === 'answered' ? form.availability : undefined,
      remarks: form.remarks,
      followUpAt: needsFollowUp && form.followUpAt ? new Date(form.followUpAt).toISOString() : '',
      followUpRemarks: needsFollowUp ? form.followUpRemarks : '',
      next,
    });
  };

  if (!open || !student || !day) return null;
  const last = student.call;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="logcall-title">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-[1px]" onClick={() => !save.isPending && onClose()} />
      <div ref={panelRef} className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-white shadow-2xl">
        <div className="bg-brand-gradient h-1.5 shrink-0" />
        <div className="border-b border-slate-100 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium uppercase tracking-wide text-violet-700">Calling for {formatDay(day.date)}</div>
              <h2 id="logcall-title" className="mt-1 truncate text-lg font-semibold text-ink">{student.name}</h2>
              <div className="mt-0.5 truncate text-xs text-slate-500">{[student.college?.name, student.course].filter(Boolean).join(' · ')}</div>
              <div className="mt-2 text-sm"><PhoneLinks phone={student.phone} /></div>
            </div>
            <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" onClick={onClose} aria-label="Close">✕</button>
          </div>
          {last && (
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-700">Last call</span>
                <CallOutcome call={last} />
                <span>{formatDateTime(last.at)}{last.by && ` · ${last.by}`}</span>
              </div>
              {last.remarks && <p className="mt-1.5 whitespace-pre-line text-slate-700">{last.remarks}</p>}
              {last.followUpRemarks && <p className="mt-1.5 whitespace-pre-line"><b className="text-slate-700">For this call:</b> {last.followUpRemarks}</p>}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-5 p-5">
          <div>
            <div className="label">What happened on the call?</div>
            <div className="flex flex-wrap gap-2">
              <Chip tone="green" active={form.status === 'answered'} onClick={() => pickStatus('answered')}>📞 Answered</Chip>
              {['not_answered', 'busy', 'switched_off', 'call_back', 'wrong_number'].map((k) => (
                <Chip key={k} tone={k === 'wrong_number' ? 'red' : 'amber'} active={form.status === k} onClick={() => pickStatus(k)}>{CALL_STATUS[k].label}</Chip>
              ))}
            </div>
          </div>

          {form.status === 'answered' && (
            <div>
              <div className="label">Can they come on {formatDay(day.date)}?</div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(AVAILABILITY).map(([k, a]) => (
                  <Chip key={k} tone={k === 'available' ? 'green' : k === 'not_available' ? 'red' : 'amber'} active={form.availability === k} onClick={() => pickAvailability(k)}>
                    {a.icon} {a.label}
                  </Chip>
                ))}
              </div>
              {form.availability === 'not_available' && (
                <p className="mt-2 text-xs text-slate-500">They stay eligible, so you can call them again for a later date.</p>
              )}
            </div>
          )}

          {form.status && (
            <div>
              <label className="label" htmlFor="call-remarks">Remarks</label>
              <textarea id="call-remarks" rows={3} maxLength={1000} className="input resize-y"
                placeholder={form.status === 'answered' ? 'e.g. Coming with 2 friends · Has exam that week' : 'Anything worth noting'}
                value={form.remarks} onChange={(e) => set('remarks', e.target.value)} />
            </div>
          )}

          {needsFollowUp && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <div className="text-sm font-semibold text-amber-800">Follow-up</div>
              <label className="label mt-3" htmlFor="call-followup">Call again on</label>
              <input id="call-followup" type="datetime-local" className="input" value={form.followUpAt} onChange={(e) => set('followUpAt', e.target.value)} />
              <label className="label mt-3" htmlFor="call-followup-remarks">Follow-up remarks</label>
              <textarea id="call-followup-remarks" rows={2} maxLength={1000} className="input resize-y" placeholder="What to say or ask on the next call"
                value={form.followUpRemarks} onChange={(e) => set('followUpRemarks', e.target.value)} />
            </div>
          )}

          {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

          {forThisDay.length > 0 && (
            <div>
              <div className="label">Calls for this date ({forThisDay.length})</div>
              <ol className="space-y-2">
                {forThisDay.map((c) => (
                  <li key={c._id} className="rounded-lg border border-slate-100 p-2.5 text-xs text-slate-600">
                    <div className="flex flex-wrap items-center gap-2">
                      <CallOutcome call={c} />
                      <span>{formatDateTime(c.createdAt)}{c.calledBy?.name && ` · ${c.calledBy.name}`}</span>
                    </div>
                    {c.remarks && <p className="mt-1 whitespace-pre-line text-slate-700">{c.remarks}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white p-4 sm:flex-row sm:justify-end">
          <button className="btn-secondary" disabled={save.isPending} onClick={onClose}>Cancel</button>
          {hasNext && (
            <button className="btn-secondary" disabled={save.isPending} onClick={() => submit(true)}>Save and next →</button>
          )}
          <button className="btn-primary" disabled={save.isPending} onClick={() => submit(false)}>
            {save.isPending ? 'Saving…' : 'Save call'}
          </button>
        </div>
      </div>
    </div>
  );
}
