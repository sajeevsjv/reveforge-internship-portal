import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { slug, useDownload } from '../components/DownloadDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import StatusBadge from '../components/StatusBadge';
import Spinner from '../components/Spinner';
import { useAuth } from '../context/AuthContext';
import { ROUNDS, ROUND_LABELS } from '../utils/scoring';
import { formatDateTime, formatDay, formatDayLong, ordinalYear } from '../utils/format';
import { CallOutcome, FollowUp, PhoneLinks } from '../components/callLabels';
import CallEditor, { CALL_QUERY_KEYS } from '../components/CallEditor';
import LogCallDrawer from '../components/LogCallDrawer';
import { WarningCard } from '../components/WarningCards';
import CourseLine from '../components/CourseLine';

const FIELDS = [
  { key: 'name', label: 'Name', required: true },
  { key: 'phone', label: 'Phone', required: true },
  { key: 'email', label: 'Email (optional)' },
  { key: 'course', label: 'Course' },
  { key: 'department', label: 'Department / Branch' },
  { key: 'year', label: 'Year of study', type: 'number' },
  { key: 'yearOfPassing', label: 'Year of passing', type: 'number' },
  { key: 'interestedIn', label: 'Interested in' },
  { key: 'place', label: 'Place' },
];

function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{value || '—'}</dd>
    </div>
  );
}

function EditForm({ student, colleges, onDone }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(FIELDS.map((f) => [f.key, student[f.key] ?? ''])),
    college: student.college?._id,
  }));
  const save = useMutation({
    mutationFn: (body) => api.patch(`/students/${student._id}`, body).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['student', student._id] });
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['student-filters'] });
      qc.invalidateQueries({ queryKey: ['warnings'] });
      qc.invalidateQueries({ queryKey: ['day-warnings'] });
      onDone();
    },
  });

  return (
    <form className="card p-6" onSubmit={(e) => { e.preventDefault(); save.mutate(form); }}>
      <h2 className="mb-4 font-semibold text-ink">Edit student</h2>
      {save.isError && <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(save.error)}</div>}
      <div className="grid gap-4 md:grid-cols-3">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label className="label">{f.label}</label>
            <input className="input" type={f.type || 'text'} required={f.required} value={form[f.key]}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          </div>
        ))}
        <div>
          <label className="label">College</label>
          <select className="input" value={form.college} onChange={(e) => setForm({ ...form, college: e.target.value })}>
            {colleges?.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="mt-6 flex gap-2">
        <button className="btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="btn-secondary" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

const CAN_CALL = ['eligible', 'absent'];
const useStudentCalls = (studentId) => useQuery({
  queryKey: ['student-calls', studentId],
  queryFn: () => api.get(`/students/${studentId}/calls`).then((r) => r.data.items),
});

/**
 * Lead status at the top of the profile (admin): the latest call result, comment and follow-up,
 * editable in place, plus "Log new call" for an open internship day.
 */
function LeadStatus({ student }) {
  const { data: calls, isLoading } = useStudentCalls(student._id);
  const [editing, setEditing] = useState(false);
  const [dayId, setDayId] = useState('');
  const [logging, setLogging] = useState(false);
  const { data: openDays } = useQuery({
    queryKey: ['days', 'upcoming'],
    queryFn: () => api.get('/days?when=upcoming').then((r) => r.data.items.filter((d) => d.status !== 'completed')),
  });

  const last = calls?.[0];
  const onDayId = String(student.internship?.day?._id || student.internship?.day || '');
  // Days this student can still be called for: any open day if they're free, else only their own day.
  const callable = (openDays || []).filter((d) => CAN_CALL.includes(student.internshipStatus) || String(d._id) === onDayId);
  const defaultDay = callable.find((d) => String(d._id) === String(last?.day?._id))?._id || callable[0]?._id || '';
  const chosen = dayId && callable.some((d) => d._id === dayId) ? dayId : defaultDay;
  const day = callable.find((d) => d._id === chosen);

  // "Last call" box in the panel: the latest call about the chosen day.
  const lastForDay = (calls || []).find((c) => String(c.day?._id) === String(chosen));
  const drawerStudent = {
    ...student,
    call: lastForDay && { ...lastForDay, at: lastForDay.createdAt, by: lastForDay.calledBy?.name },
  };
  const waitingFollowUp = last && !last.followUpAt && last.status !== 'wrong_number'
    && !['available', 'not_available'].includes(last.availability);

  return (
    <div className="card mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-ink">Lead status</h2>
          <span className="text-sm"><PhoneLinks phone={student.phone} /></span>
        </div>
        {callable.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <select className="input w-auto py-1.5 text-sm" value={chosen} onChange={(e) => setDayId(e.target.value)} aria-label="Internship day for the call">
              {callable.map((d) => <option key={d._id} value={d._id}>For {formatDay(d.date)}</option>)}
            </select>
            <button className="btn-primary py-1.5" onClick={() => setLogging(true)}>📞 Log new call</button>
          </div>
        ) : (
          <span className="text-xs text-slate-500">
            {CAN_CALL.includes(student.internshipStatus) ? 'Create an internship day to log calls.' : 'No open day to call for.'}
          </span>
        )}
      </div>

      <div className="px-5 py-4">
        {isLoading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : !last ? (
          <p className="text-sm text-slate-500">Not called yet.{callable.length > 0 && ' Use “Log new call” after calling the student.'}</p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-[auto_1fr_auto] sm:items-start">
              <div>
                <div className="text-xs font-medium text-slate-500">Status</div>
                <div className="mt-1 flex items-center gap-2">
                  <CallOutcome call={last} />
                  <span className="text-xs text-slate-500">for {last.day ? formatDay(last.day.date) : 'a deleted day'}</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">{formatDateTime(last.createdAt)}{last.calledBy?.name && ` · ${last.calledBy.name}`}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">Comment</div>
                <p className={`mt-1 whitespace-pre-line text-sm ${last.remarks ? 'text-slate-700' : 'text-slate-400'}`}>{last.remarks || 'No comment'}</p>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">Follow-up</div>
                <div className="mt-1">
                  {last.followUpAt ? <FollowUp at={last.followUpAt} /> : (
                    <span className={`text-xs ${waitingFollowUp ? 'font-medium text-amber-700' : 'text-slate-400'}`}>{waitingFollowUp ? 'Not set' : '—'}</span>
                  )}
                </div>
                {last.followUpRemarks && <p className="mt-1 max-w-[220px] text-xs text-slate-500">{last.followUpRemarks}</p>}
              </div>
            </div>
            {editing ? (
              <CallEditor key={last._id} call={last} onDone={() => setEditing(false)} />
            ) : (
              <button className="btn-secondary mt-4 py-1.5 text-sm" onClick={() => setEditing(true)}>✎ Update status, comment or follow-up</button>
            )}
          </>
        )}
      </div>

      <LogCallDrawer
        open={logging && Boolean(day)}
        student={drawerStudent}
        day={day}
        onClose={() => setLogging(false)}
      />
    </div>
  );
}

/** Every availability call to the student, newest first (admin). */
function CallHistory({ studentId, studentName }) {
  const qc = useQueryClient();
  const [removing, setRemoving] = useState(null);
  const [clearing, setClearing] = useState(false);
  const [clearOk, setClearOk] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const { data: calls, isLoading } = useStudentCalls(studentId);
  const refresh = () => CALL_QUERY_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const del = useMutation({
    mutationFn: (callId) => api.delete(`/calls/${callId}`),
    onSuccess: () => {
      setRemoving(null);
      refresh();
    },
  });
  const clearAll = useMutation({
    mutationFn: () => api.delete(`/students/${studentId}/calls`),
    onSuccess: () => {
      setClearing(false);
      setClearOk(false);
      refresh();
    },
  });
  const days = new Set((calls || []).map((c) => c.day?._id).filter(Boolean)).size;
  const waiting = (calls || []).some((c, idx, all) => c.availability === 'available'
    && all.findIndex((x) => String(x.day?._id) === String(c.day?._id)) === idx); // latest call for a day says Available

  return (
    <div className="card mt-6 p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold text-ink">Call history {calls?.length ? <span className="font-normal text-slate-400">({calls.length})</span> : null}</h2>
        <div className="flex items-center gap-3">
          {calls?.length > 0 && (
            <button className="btn-danger-soft px-3 py-1.5 text-xs" onClick={() => { setClearOk(false); clearAll.reset(); setClearing(true); }}>Delete all calls</button>
          )}
        </div>
      </div>
      {isLoading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : !calls?.length ? (
        <p className="text-sm text-slate-500">No calls yet.</p>
      ) : (
        <ol className="relative space-y-4 border-l border-slate-200 pl-5">
          {calls.map((c) => (
            <li key={c._id} className="relative">
              <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-violet-500 ring-4 ring-white" />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <CallOutcome call={c} />
                <span className="text-slate-500">for</span>
                {c.day ? <Link className="font-medium text-violet-700 hover:underline" to={`/days/${c.day._id}`}>{formatDay(c.day.date)}</Link> : <span className="text-slate-400">deleted day</span>}
                <span className="text-xs text-slate-400">· {formatDateTime(c.createdAt)}{c.calledBy?.name && ` · ${c.calledBy.name}`}</span>
                <span className="ml-auto flex gap-3">
                  <button className="text-xs font-medium text-violet-700 hover:underline" onClick={() => setEditingId(editingId === c._id ? null : c._id)}>
                    {editingId === c._id ? 'Close' : 'Edit'}
                  </button>
                  <button className="text-xs text-slate-400 hover:text-red-600" onClick={() => setRemoving(c)}>Delete</button>
                </span>
              </div>
              {c.remarks && <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{c.remarks}</p>}
              {(c.followUpAt || c.followUpRemarks) && (
                <p className="mt-1 text-xs text-slate-500">
                  <b className="text-slate-600">Follow-up</b>{c.followUpAt && <> · <FollowUp at={c.followUpAt} /></>}{c.followUpRemarks && ` · ${c.followUpRemarks}`}
                </p>
              )}
              {editingId === c._id && <CallEditor call={c} onDone={() => setEditingId(null)} />}
            </li>
          ))}
        </ol>
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        danger
        busy={del.isPending}
        title="Delete this call?"
        confirmLabel="Delete call"
        onConfirm={() => del.mutate(removing._id)}
        onCancel={() => setRemoving(null)}
      >
        <p>The call on {removing && formatDateTime(removing.createdAt)} will be removed from the history. The student’s latest call for that date will be the one before it.</p>
        {del.isError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-700">{errorMessage(del.error)}</p>}
      </ConfirmDialog>
      <ConfirmDialog
        open={clearing}
        danger
        busy={clearAll.isPending}
        title={`Delete all calls for ${studentName}?`}
        confirmLabel={`Delete ${calls?.length || 0} call${calls?.length === 1 ? '' : 's'}`}
        confirmDisabled={!clearOk}
        onConfirm={() => clearAll.mutate()}
        onCancel={() => setClearing(false)}
      >
        <p>
          All <b>{calls?.length || 0}</b> call{calls?.length === 1 ? '' : 's'} logged for this student
          {days > 1 ? ` across ${days} internship days` : ''} will be removed: call status, availability, remarks and follow-ups.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate-600">
          <li>They will show as <b>Not called</b> again in the calling list.</li>
          {waiting && <li className="text-red-700">They said they are <b>available</b> for a day and will no longer be waiting to be added there.</li>}
          <li>Their internship record, attendance and marks are not affected.</li>
        </ul>
        <label className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          <input type="checkbox" className="mt-0.5" checked={clearOk} onChange={(e) => setClearOk(e.target.checked)} />
          I understand all call logs for this student will be permanently deleted.
        </label>
        <p className="mt-3 font-medium text-red-700">This can't be undone.</p>
        {clearAll.isError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-700">{errorMessage(clearAll.error)}</p>}
      </ConfirmDialog>
    </div>
  );
}

export default function StudentProfile() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const download = useDownload();
  const navigate = useNavigate();
  const location = useLocation();
  // Back goes where the user came from (an internship day, a filtered list, reports); default: students.
  const from = location.state?.from;
  const back = typeof from?.path === 'string' && from.path.startsWith('/') && from.label ? from : { path: '/students', label: 'Back to students' };
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: s, isLoading, error } = useQuery({ queryKey: ['student', id], queryFn: () => api.get(`/students/${id}`).then((r) => r.data) });
  const { data: filters } = useQuery({ queryKey: ['student-filters'], queryFn: () => api.get('/students/filters').then((r) => r.data), enabled: editing });

  const [understood, setUnderstood] = useState(false);
  const del = useMutation({
    mutationFn: () => api.delete(`/students/${id}${s?.internship || s?.attemptHistory?.length || s?.internshipStatus !== 'eligible' ? '?force=true' : ''}`),
    onSuccess: () => {
      ['students', 'student-filters', 'dashboard', 'colleges', 'report', 'days', 'day', 'participants', 'candidates'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      navigate('/students', { replace: true });
    },
  });

  if (isLoading) return <Spinner page />;
  if (error) return <div className="card p-6 text-red-700">{errorMessage(error)}</div>;

  const i = s.internship;
  const attended = i?.attendance === 'present';
  const hasMarks = attended && ROUNDS.some((r) => i[r]?.marks != null);
  const allMarks = attended && ROUNDS.every((r) => i[r]?.marks != null);
  const noRemarks = hasMarks && !i.overallRemarks;
  const dayId = i?.day?._id || i?.day;

  return (
    <>
      <Link to={back.path} className="text-sm text-violet-700 hover:underline">← {back.label}</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-100 text-xl font-semibold text-violet-700">
            {s.name[0]}
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-ink">{s.name}</h1>
            <div className="mt-1 flex items-center gap-2 text-sm text-slate-500">
              <CourseLine s={s} /> · <StatusBadge status={s.internshipStatus} />
            </div>
          </div>
        </div>
        {!editing && (
          <div className="flex flex-wrap gap-2">
            {hasMarks ? (
              <button className="btn-primary" onClick={() => download({
                url: `/reports/student/${s._id}/scorecard.pdf`,
                fileName: `scorecard-${slug(s.name)}.pdf`,
                title: `Download ${s.name}'s scorecard?`,
                details: [
                  `${i.day?.title || 'Internship'} · ${s.college?.name || ''}`,
                  'Student details, marks for each round, total score and remarks',
                  i.percentage != null ? `Overall score: ${i.percentage}%` : 'Some rounds are not marked yet, so there is no overall score',
                ],
                note: [
                  !allMarks ? 'Not all three rounds are marked: the scorecard will show “Incomplete”.' : null,
                  noRemarks ? 'No personal remarks yet: the Performance section will be empty.' : null,
                  !s.course ? 'No course added: the scorecard will show no course.' : null,
                ].filter(Boolean),
              })}>
                Download scorecard (PDF)
              </button>
            ) : attended ? (
              <button className="btn-secondary" disabled title="Available once marks are entered for this student">
                Scorecard (marks pending)
              </button>
            ) : null}
            {isAdmin && (
              <>
                <button className="btn-secondary" onClick={() => setEditing(true)}>Edit</button>
                <button className="btn-danger-soft" onClick={() => { setUnderstood(false); del.reset(); setConfirmDelete(true); }}>Delete</button>
              </>
            )}
          </div>
        )}
      </div>

      {!editing && (!s.course || noRemarks) && (
        <div className="mb-5 grid gap-3 lg:grid-cols-2">
          {!s.course && (
            <WarningCard
              title="Course not added"
              text={`Without a course, AI remarks can't suggest matching Reveforge programs${hasMarks ? ' and the scorecard shows no course' : ''}.`}
            >
              {isAdmin && <button className="text-amber-900 hover:underline" onClick={() => setEditing(true)}>Add course →</button>}
            </WarningCard>
          )}
          {noRemarks && (
            <WarningCard
              title="Scorecard has no remarks"
              text="Marks are entered but there are no personal remarks, so the Performance section of the scorecard will be empty."
              actions={dayId ? [{ label: 'Write remarks', to: `/days/${dayId}?tab=marks` }] : []}
            />
          )}
        </div>
      )}

      {isAdmin && !editing && <LeadStatus student={s} />}

      {editing ? (
        <EditForm student={s} colleges={filters?.colleges} onDone={() => setEditing(false)} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="card p-6 lg:col-span-2">
            <h2 className="mb-4 font-semibold text-ink">Student details</h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
              <Detail label="Phone" value={s.phone} />
              <Detail label="Email" value={s.email} />
              <Detail label="Place" value={s.place} />
              <Detail label="College" value={s.college?.name} />
              <Detail label="Course" value={s.course} />
              <Detail label="Department / Branch" value={s.department} />
              <Detail label="Year of study" value={s.year && ordinalYear(s.year)} />
              <Detail label="Year of passing" value={s.yearOfPassing} />
              <Detail label="Interested in" value={s.interestedIn} />
              <Detail label="Added on" value={formatDateTime(s.createdAt)} />
              <Detail label="Last updated" value={formatDateTime(s.updatedAt)} />
            </dl>
          </div>

          <div className="card p-6">
            <h2 className="mb-4 font-semibold text-ink">Internship</h2>
            {!i ? (
              <p className="text-sm text-slate-500">
                Not added to an internship day yet. This student is <b className="text-emerald-700">eligible</b> for the one-day internship.
              </p>
            ) : (
              <dl className="space-y-3">
                <Detail label="Date" value={<Link className="text-violet-700 hover:underline" to={`/days/${i.day?._id}`}>{formatDayLong(i.day?.date)}</Link>} />
                <Detail label="Attendance" value={<span className="capitalize">{i.attendance}</span>} />
                {i.attendance === 'present' && (
                  <div className="rounded-lg border border-slate-200">
                    {ROUNDS.map((r) => (
                      <div key={r} className="flex justify-between border-b border-slate-100 px-3 py-2 text-sm">
                        <span className="text-slate-600">{ROUND_LABELS[r]}</span>
                        <span className="tabular-nums font-medium">
                          {i[r]?.marks ?? '—'} <span className="font-normal text-slate-400">/ {i.day?.maxMarks?.[r]}</span>
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between bg-slate-50 px-3 py-2 text-sm">
                      <span className="font-medium">Total</span>
                      <span className="tabular-nums font-semibold">
                        {i.total ?? '—'}
                        <span className="font-normal text-slate-400"> / {ROUNDS.reduce((n, r) => n + (i.day?.maxMarks?.[r] || 0), 0)}</span>
                        {i.percentage != null && <span className="ml-2">{i.percentage}%</span>}
                      </span>
                    </div>
                  </div>
                )}
                {i.overallRemarks && <Detail label="Remarks" value={i.overallRemarks} />}
                {i.attendance === 'present' && i.day?.commonRemarks && <Detail label="Common remarks (whole batch)" value={i.day.commonRemarks} />}
              </dl>
            )}
            {s.internshipStatus === 'absent' && (
              <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Was absent. Can be added to another internship day.</p>
            )}
            {s.attemptHistory?.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-xs font-medium text-slate-500">Earlier internship days (absent)</h3>
                <ul className="space-y-1.5 text-sm">
                  {s.attemptHistory.map((a, idx) => (
                    <li key={idx} className="flex justify-between">
                      <Link className="text-slate-700 hover:text-violet-700" to={`/days/${a.day?._id}`}>{formatDay(a.day?.date)}</Link>
                      <span className="capitalize text-amber-700">{a.outcome}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
      {isAdmin && !editing && <CallHistory studentId={s._id} studentName={s.name} />}
      <ConfirmDialog
        open={confirmDelete}
        danger
        busy={del.isPending}
        title={`Delete ${s.name}?`}
        confirmLabel="Delete student"
        confirmDisabled={Boolean(i || s.attemptHistory?.length || s.internshipStatus !== 'eligible') && !understood}
        onConfirm={() => del.mutate()}
        onCancel={() => setConfirmDelete(false)}
      >
        <p>{s.name} ({s.phone}) will be removed from the portal.</p>
        {Boolean(i || s.attemptHistory?.length || s.internshipStatus !== 'eligible') && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
            <p className="font-medium">This student has an internship record.</p>
            <p className="mt-1 text-xs">
              {i?.day?.title ? `${i.day.title}: ` : ''}their attendance{i?.total != null ? ` and marks (${i.total}${i.percentage != null ? `, ${i.percentage}%` : ''})` : ''} will be deleted too, and will no longer appear in result sheets and reports.
            </p>
            <label className="mt-3 flex items-start gap-2 text-xs font-medium">
              <input type="checkbox" className="mt-0.5" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              I understand this student's internship record will be permanently deleted.
            </label>
          </div>
        )}
        <p className="mt-3 font-medium text-red-700">This can't be undone.</p>
        {del.isError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-700">{errorMessage(del.error)}</p>}
      </ConfirmDialog>
    </>
  );
}
