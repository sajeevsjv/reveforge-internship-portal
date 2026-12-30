import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { formatDay, formatDateTime } from '../utils/format';
import { CallOutcome, FollowUp, PhoneLinks } from './callLabels';
import LogCallDrawer from './LogCallDrawer';
import CallEditor from './CallEditor';

// Result tiles, in the order a caller works through them.
const TILES = [
  { key: 'followup', label: 'Follow-up due', tone: 'red', hint: 'Call these first' },
  { key: 'not_called', label: 'Not called', tone: 'slate' },
  { key: 'available', label: 'Available', tone: 'green' },
  { key: 'not_sure', label: 'Not sure', tone: 'amber' },
  { key: 'not_reached', label: 'Not reached', tone: 'amber' },
  { key: 'not_available', label: 'Not available', tone: 'slate' },
  { key: 'wrong_number', label: 'Wrong number', tone: 'slate', hideZero: true },
];
const TONE = {
  red: 'text-red-600',
  green: 'text-emerald-700',
  amber: 'text-amber-700',
  slate: 'text-ink',
};

// Why a student is in the "call next" queue.
const REASON = {
  followup: { label: 'Follow-up due', cls: 'bg-red-50 text-red-700 ring-red-200' },
  not_sure: { label: 'Not sure yet', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  not_reached: { label: 'Try again', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  not_called: { label: 'New', cls: 'bg-violet-50 text-violet-700 ring-violet-200' },
};

/** Modal around the inline call editor (update the last call's status, comment and follow-up). */
function EditLastCall({ item, day, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const c = item.call;
  const call = { _id: c.id, status: c.status, availability: c.availability, remarks: c.remarks, followUpAt: c.followUpAt, followUpRemarks: c.followUpRemarks, day };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Update call for ${item.name}`}>
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="bg-brand-gradient h-1.5" />
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-violet-700">Update last call · {formatDay(day.date)}</div>
              <h2 className="mt-1 text-lg font-semibold text-ink">{item.name}</h2>
              <div className="mt-1 text-sm"><PhoneLinks phone={item.phone} /></div>
            </div>
            <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <CallEditor call={call} onDone={onClose} />
        </div>
      </div>
    </div>
  );
}

/**
 * Dashboard card (admin): calls for the nearest open internship day. Counts per result link to
 * the calling list, and the "Call next" queue lets you log or update a call without leaving.
 */
export default function CallStatusCard() {
  const [dayId, setDayId] = useState('');
  const [drawer, setDrawer] = useState(null); // { queue, index }
  const [editing, setEditing] = useState(null);
  const { data, isLoading } = useQuery({
    queryKey: ['calls-overview', dayId],
    queryFn: () => api.get(`/calls/overview${dayId ? `?day=${dayId}` : ''}`).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

  if (isLoading) return <div className="card mb-6 h-40 animate-pulse bg-white" />;
  if (!data?.day) {
    return (
      <div className="card mb-6 flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="font-semibold text-ink">📞 Availability calls</h2>
          <p className="mt-0.5 text-sm text-slate-500">No upcoming internship day yet. Create one, then call students for it.</p>
        </div>
        <Link className="btn-primary" to="/days">Plan an internship day</Link>
      </div>
    );
  }

  const { day, counts, queue, recent } = data;
  const filled = Math.min(100, Math.round((day.taken / day.capacity) * 100));
  const calledPct = counts.all ? Math.round(((counts.all - counts.not_called) / counts.all) * 100) : 0;
  const listUrl = (tab) => `/students?calling=${day._id}${tab ? `&call=${tab}` : ''}`;
  const current = drawer?.queue[drawer.index];

  return (
    <section className="card mb-6 overflow-hidden" aria-labelledby="calls-card-title">
      <div className="bg-brand-gradient h-1" />
      {/* Header: which day, seats, shortcuts */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="calls-card-title" className="text-base font-semibold text-ink">📞 Calls for</h2>
            {data.days.length > 1 ? (
              <select className="input w-auto py-1 text-sm font-semibold text-violet-700" value={day._id} onChange={(e) => setDayId(e.target.value)} aria-label="Internship day">
                {data.days.map((d) => <option key={d._id} value={d._id}>{formatDay(d.date)}</option>)}
              </select>
            ) : (
              <span className="text-base font-semibold text-violet-700">{formatDay(day.date)}</span>
            )}
            {day.status === 'ongoing' && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">Ongoing</span>}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${filled}%` }} />
              </div>
              <span><b className="text-ink">{day.taken}</b> / {day.capacity} seats filled · {day.seatsLeft} left</span>
            </div>
            <span>{calledPct}% of {counts.all} students called</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn-secondary py-1.5 text-sm" to={`/days/${day._id}?tab=calls`}>Open day</Link>
          <Link className="btn-primary py-1.5 text-sm" to={listUrl('')}>Calling list →</Link>
        </div>
      </div>

      {/* Result tiles: each opens the calling list on that tab */}
      <div className="grid grid-cols-3 gap-px bg-slate-100 sm:grid-cols-4 lg:grid-cols-7">
        {TILES.filter((t) => !(t.hideZero && !counts[t.key])).map((t) => {
          const n = counts[t.key] || 0;
          const urgent = t.key === 'followup' && n > 0;
          return (
            <Link key={t.key} to={listUrl(t.key)} className={`group bg-white px-4 py-3 transition hover:bg-violet-50/60 ${urgent ? 'bg-red-50/60' : ''}`}>
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                {urgent && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />}
                {t.label}
              </div>
              <div className={`mt-0.5 text-xl font-semibold tabular-nums ${n ? TONE[t.tone] : 'text-slate-300'}`}>{n}</div>
              <div className="text-[10px] text-slate-400 opacity-0 transition group-hover:opacity-100">View →</div>
            </Link>
          );
        })}
      </div>

      {data.availableNotAdded > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-100 bg-emerald-50 px-5 py-2.5 text-sm text-emerald-900">
          <span>✅ <b>{data.availableNotAdded}</b> student{data.availableNotAdded === 1 ? '' : 's'} said they can come but {data.availableNotAdded === 1 ? "isn't" : "aren't"} added to the day yet.</span>
          <Link className="font-semibold hover:underline" to={`/days/${day._id}?tab=calls`}>Add them →</Link>
        </div>
      )}

      <div className="grid gap-0 border-t border-slate-100 lg:grid-cols-[1.6fr_1fr]">
        {/* Call next */}
        <div className="p-5 lg:border-r lg:border-slate-100">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">Call next</h3>
            {data.queueTotal > queue.length && <Link className="text-xs font-medium text-violet-700 hover:underline" to={listUrl(counts.followup ? 'followup' : 'not_called')}>All {data.queueTotal} →</Link>}
          </div>
          {!queue.length ? (
            <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">🎉 Nobody left to call for this day.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {queue.map((s, i) => (
                <li key={s._id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/students/${s._id}`} state={{ from: { path: '/', label: 'Back to dashboard' } }} className="truncate font-medium text-ink hover:text-violet-700">{s.name}</Link>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${REASON[s.reason].cls}`}>{REASON[s.reason].label}</span>
                      {s.call && <CallOutcome call={s.call} />}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                      <PhoneLinks phone={s.phone} />
                      {s.call?.followUpAt && <span>Follow-up <FollowUp at={s.call.followUpAt} /></span>}
                      <span className="truncate">{s.call?.remarks || s.call?.followUpRemarks || [s.course, s.college?.name].filter(Boolean).join(' · ')}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {s.call && (
                      <button className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-violet-700"
                        onClick={() => setEditing(s)} title="Update the last call's status, comment or follow-up">
                        ✎ Update
                      </button>
                    )}
                    <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => setDrawer({ queue, index: i })}>📞 Log call</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent calls */}
        <div className="border-t border-slate-100 p-5 lg:border-t-0">
          <h3 className="mb-3 text-sm font-semibold text-ink">Latest calls</h3>
          {!recent.length ? (
            <p className="text-sm text-slate-500">No calls logged for this day yet.</p>
          ) : (
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {recent.map((c) => (
                <li key={c._id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-violet-400 ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-1.5 text-sm">
                    <Link to={`/students/${c.student._id}`} state={{ from: { path: '/', label: 'Back to dashboard' } }} className="font-medium text-ink hover:text-violet-700">{c.student.name}</Link>
                    <CallOutcome call={c} />
                  </div>
                  <div className="text-[11px] text-slate-400">{formatDateTime(c.at)}{c.by && ` · ${c.by}`}</div>
                  {c.remarks && <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{c.remarks}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <LogCallDrawer
        open={Boolean(current)}
        student={current}
        day={day}
        onClose={() => setDrawer(null)}
        hasNext={Boolean(drawer && drawer.index < drawer.queue.length - 1)}
        onNext={() => setDrawer((d) => ({ ...d, index: d.index + 1 }))}
      />
      {editing && <EditLastCall item={editing} day={day} onClose={() => setEditing(null)} />}
    </section>
  );
}
