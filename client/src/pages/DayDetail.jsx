import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { slug, useDownload } from '../components/DownloadDialog';
import Spinner from '../components/Spinner';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import DayForm from '../components/DayForm';
import DayStatusBadge from '../components/DayStatusBadge';
import StudentFilters, { SearchBox } from '../components/StudentFilters';
import AssignFromFile from '../components/AssignFromFile';
import MarksSheet from '../components/MarksSheet';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, formatDayLong, ordinalYear, todayInput, toInputDate } from '../utils/format';
import { PhoneLinks } from '../components/callLabels';
import { ROUNDS } from '../utils/scoring';
import AttendanceSummary, { ATTENDANCE_KEYS } from '../components/AttendanceSummary';
import WarningCards from '../components/WarningCards';
import CourseLine from '../components/CourseLine';

const ASSIGNABLE = ['eligible', 'absent'];

function Notice({ tone = 'info', children, onClose }) {
  const styles = {
    info: 'bg-violet-50 text-violet-800 border-violet-200',
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    error: 'bg-red-50 text-red-700 border-red-200',
    warn: 'bg-amber-50 text-amber-800 border-amber-200',
  };
  return (
    <div className={`mb-4 flex items-start justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${styles[tone]}`}>
      <div>{children}</div>
      {onClose && <button className="opacity-60 hover:opacity-100" onClick={onClose}>✕</button>}
    </div>
  );
}

// ------------------------------------------------------------------ participants tab

function AttendanceButtons({ value, disabled, onChange }) {
  const opts = [
    ['present', 'Present', 'bg-emerald-600 text-white', 'hover:bg-emerald-50 hover:text-emerald-700'],
    ['absent', 'Absent', 'bg-amber-500 text-white', 'hover:bg-amber-50 hover:text-amber-700'],
  ];
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-slate-300">
      {opts.map(([key, label, active, hover]) => (
        <button
          key={key}
          disabled={disabled}
          onClick={() => onChange(value === key ? 'pending' : key)}
          title={value === key ? 'Click again to reset to pending' : ''}
          className={`px-3 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${value === key ? active : `bg-white text-slate-600 ${hover}`}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function ParticipantsTab({ day, isAdmin, onChanged, setNotice, onOpenMarks, show = 'all', onShowAll }) {
  const location = useLocation();
  const backTo = { from: { path: location.pathname + location.search, label: `Back to ${day.title}` } };
  const { data, isLoading } = useQuery({
    queryKey: ['participants', day._id],
    queryFn: () => api.get(`/days/${day._id}/participants`).then((r) => r.data.items),
  });
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(null); // the student to remove
  const [removeAck, setRemoveAck] = useState(false);

  const locked = day.status === 'completed';
  const canEdit = day.canEvaluate && !locked; // admin, or an evaluator assigned to this day
  const started = toInputDate(day.date) <= todayInput();
  const canMarkAttendance = canEdit && started;

  const run = async (fn, success) => {
    setBusy(true);
    try {
      const res = await fn();
      if (success) setNotice({ tone: 'success', text: typeof success === 'function' ? success(res) : success });
      onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const setAttendance = (ids, attendance) =>
    run(
      () => api.patch(`/days/${day._id}/attendance`, { updates: ids.map((studentId) => ({ studentId, attendance })) }),
      ids.length > 1
        ? (res) => `${res.data.updated} marked ${attendance}${res.data.skipped ? ` · ${res.data.skipped} unchanged (already ${attendance}, or have marks so stay present)` : ''}`
        : null
    ).then(() => setSelected(new Set()));

  const hasResults = (st) => st.internship.attendance === 'present' || ROUNDS.some((r) => st.internship[r]?.marks != null);
  const askRemove = (st) => {
    setRemoveAck(false);
    setConfirmRemove(st);
  };
  const remove = (st) =>
    run(
      () => api.delete(`/days/${day._id}/participants/${st._id}`, { params: hasResults(st) ? { force: true } : {} }),
      `${st.name} removed from this day`
    ).then(() => {
      setConfirmRemove(null);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(st._id);
        return next;
      });
    });

  if (isLoading) return <Spinner />;
  // `show` comes from the attendance numbers at the top: present, absent, pending (not marked) or all.
  const items = (data || []).filter((s) => show === 'all' || s.internship.attendance === show);
  const allSelected = items.length > 0 && items.every((s) => selected.has(s._id));
  const toggle = (id) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };
  const showActions = isAdmin && !locked;
  const colCount = 5 + (canMarkAttendance ? 1 : 0) + (showActions ? 1 : 0);

  return (
    <div className="card overflow-hidden">
      {show !== 'all' && (
        <div className="flex flex-wrap items-center gap-3 border-b border-violet-100 bg-violet-50/70 px-4 py-2.5 text-sm text-violet-900">
          <span>Showing <b>{items.length}</b> {SHOW_TEXT[show]} student{items.length === 1 ? '' : 's'}</span>
          <button className="font-medium text-violet-700 hover:underline" onClick={onShowAll}>Show all {data?.length ?? 0}</button>
        </div>
      )}
      {canMarkAttendance && items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          <span className="text-slate-600">{selected.size ? `${selected.size} selected` : 'Select students to mark attendance in bulk'}</span>
          <button className="btn-secondary py-1.5" disabled={!selected.size || busy} onClick={() => setAttendance([...selected], 'present')}>
            Mark present
          </button>
          <button className="btn-secondary py-1.5" disabled={!selected.size || busy} onClick={() => setAttendance([...selected], 'absent')}>
            Mark absent
          </button>
          <button className="ml-auto text-xs font-medium text-violet-700 hover:underline" onClick={onOpenMarks}>Attendance &amp; marks together in the marks sheet →</button>
        </div>
      )}
      {canEdit && !started && items.length > 0 && (
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
          Attendance and marks can be entered from {formatDayLong(day.date)}.
        </div>
      )}
      {!day.canEvaluate && !locked && (
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
          View only: you are not an evaluator for this internship day.
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead className="bg-slate-50">
            <tr>
              {canMarkAttendance && (
                <th className="th w-10">
                  <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((s) => s._id)))} />
                </th>
              )}
              <th className="th">Student</th>
              <th className="th">College / Course</th>
              <th className="th hidden lg:table-cell">Interested in</th>
              <th className="th">Attendance</th>
              <th className="th">Marks</th>
              {showActions && <th className="th" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((s) => {
              const i = s.internship;
              return (
                  <tr key={s._id}>
                    {canMarkAttendance && (
                      <td className="td"><input type="checkbox" checked={selected.has(s._id)} onChange={() => toggle(s._id)} /></td>
                    )}
                    <td className="td">
                      <Link to={`/students/${s._id}`} state={backTo} className="font-medium text-ink hover:text-violet-700">{s.name}</Link>
                      <div className="text-xs tabular-nums text-slate-500">{s.phone}</div>
                    </td>
                    <td className="td">
                      <div className="max-w-[220px] truncate" title={s.college?.name}>{s.college?.name}</div>
                      <div className="text-xs text-slate-500"><CourseLine s={{ course: s.course, year: s.year }} year /></div>
                    </td>
                    <td className="td hidden lg:table-cell">{s.interestedIn || '—'}</td>
                    <td className="td">
                      {canMarkAttendance ? (
                        <AttendanceButtons value={i.attendance} disabled={busy} onChange={(a) => setAttendance([s._id], a)} />
                      ) : (
                        <span className="text-xs capitalize">{i.attendance}</span>
                      )}
                    </td>
                    <td className="td whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        {i.attendance !== 'present' ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : i.percentage != null ? (
                          <span className="text-sm tabular-nums">
                            <span className="text-slate-500">{ROUNDS.map((r) => i[r]?.marks).join(' + ')} = </span>
                            <b>{i.total}</b> · {i.percentage}%
                          </span>
                        ) : (
                          <span className="text-xs text-amber-600">{i.total != null ? `${i.total} so far` : 'Marks pending'}</span>
                        )}
                        {canMarkAttendance && i.attendance === 'present' && (
                          <button className="text-xs font-medium text-violet-700 hover:underline" onClick={onOpenMarks}>
                            {i.total != null ? 'Edit marks' : 'Enter marks'}
                          </button>
                        )}
                      </div>
                    </td>
                    {showActions && (
                      <td className="td text-right">
                        <button className="link-danger" disabled={busy} onClick={() => askRemove(s)}>Remove</button>
                      </td>
                    )}
                  </tr>
              );
            })}
            {!items.length && (
              <tr><td colSpan={colCount} className="td py-10 text-center text-slate-400">
                {show !== 'all' && data?.length
                  ? `No ${SHOW_TEXT[show]} students.`
                  : <>No students assigned yet.{isAdmin && !locked && ' Use the “Add students” tab.'}</>}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      {isAdmin && locked && items.length > 0 && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
          This internship is completed. Reopen it to remove students.
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        danger
        title={confirmRemove ? `Remove ${confirmRemove.name} from this internship?` : ''}
        confirmLabel="Remove student"
        busy={busy}
        confirmDisabled={confirmRemove ? hasResults(confirmRemove) && !removeAck : false}
        onConfirm={() => remove(confirmRemove)}
        onCancel={() => setConfirmRemove(null)}
      >
        {confirmRemove && (
          <>
            <p>
              The student goes back to the {confirmRemove.attemptHistory?.length ? 'absent list (their earlier attempt is restored)' : 'eligible list'} and
              can be added to another internship day. Their seat here is freed.
            </p>
            {hasResults(confirmRemove) && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
                <p>
                  <b>{confirmRemove.name}</b> is already marked present
                  {ROUNDS.some((r) => confirmRemove.internship[r]?.marks != null) ? ' and has marks' : ''} on this day.
                  Their attendance, marks and remarks for this day will be deleted.
                </p>
                <label className="mt-2 flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={removeAck} onChange={(e) => setRemoveAck(e.target.checked)} />
                  I understand, remove them anyway
                </label>
              </div>
            )}
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}

// ------------------------------------------------------------------ calls tab

/** Students who said on the phone they can come, ready to be added in one click. */
function CallsTab({ day, seatsLeft, available, setNotice, onAdded }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const items = available?.items || [];
  const allSelected = items.length > 0 && items.every((s) => selected.has(s._id));
  const toggle = (sid) => setSelected((cur) => {
    const next = new Set(cur);
    if (next.has(sid)) next.delete(sid); else next.add(sid);
    return next;
  });
  const callLink = `/students?calling=${day._id}`;

  const add = async (ids) => {
    if (ids.length > seatsLeft) {
      setNotice({ tone: 'error', text: `Only ${seatsLeft} seat(s) left, but ${ids.length} students are selected. Select fewer or increase the seats.` });
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post(`/days/${day._id}/participants`, { studentIds: ids });
      const skipped = data.skipped?.length ? ` ${data.skipped.length} could not be added: ${data.skipped.map((s) => [s.name, s.reason].filter(Boolean).join(' – ')).join('; ')}.` : '';
      setNotice({ tone: data.skipped?.length ? 'warn' : 'success', text: `${data.added} available student(s) added to this day.${skipped}` });
      setSelected(new Set());
      onAdded();
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-slate-600">
          <b className="text-ink">{available?.confirmed ?? '…'}</b> said they can come ·{' '}
          <b className="text-ink">{available?.added ?? '…'}</b> already added ·{' '}
          <b className="text-emerald-700">{items.length}</b> waiting to be added ·{' '}
          <span className={seatsLeft ? '' : 'font-medium text-red-600'}>{seatsLeft} seat(s) left</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn-secondary" to={callLink}>📞 Call students</Link>
          {items.length > 0 && (
            <button className="btn-primary" disabled={busy || !seatsLeft} onClick={() => add(selected.size ? [...selected] : items.map((s) => s._id))}>
              {busy ? 'Adding…' : selected.size ? `Add selected (${selected.size})` : `Add all available (${items.length})`}
            </button>
          )}
        </div>
      </div>
      {items.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="th w-10"><input type="checkbox" aria-label="Select all" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((s) => s._id)))} /></th>
                <th className="th">Student</th>
                <th className="th">College / Course</th>
                <th className="th">Call remarks</th>
                <th className="th">Confirmed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((s) => (
                <tr key={s._id} className="cursor-pointer hover:bg-violet-50/50" onClick={() => navigate(`/students/${s._id}`, { state: { from: { path: location.pathname + location.search, label: 'Back to internship day' } } })}>
                  <td className="td" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${s.name}`} checked={selected.has(s._id)} onChange={() => toggle(s._id)} /></td>
                  <td className="td">
                    <div className="font-medium text-ink">{s.name}</div>
                    <div className="text-xs"><PhoneLinks phone={s.phone} /></div>
                  </td>
                  <td className="td">
                    <div className="max-w-[240px] truncate" title={s.college?.name}>{s.college?.name}</div>
                    <div className="max-w-[240px] truncate text-xs text-slate-500"><CourseLine s={s} /></div>
                  </td>
                  <td className="td max-w-[280px] text-xs text-slate-600"><div className="line-clamp-2 whitespace-pre-line">{s.call?.remarks || '—'}</div></td>
                  <td className="td whitespace-nowrap text-xs text-slate-500">{formatDateTime(s.call?.at)}{s.call?.by && <div>{s.call.by}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-10 text-center text-sm text-slate-500">
          {available ? 'No one is waiting to be added.' : 'Loading…'}
          {available && (
            <div className="mt-3">
              <Link className="font-medium text-violet-700 hover:underline" to={callLink}>Call students for this date →</Link>
              <div className="mt-1 text-xs text-slate-400">Students you mark “Available” on the call appear here, ready to add.</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ add students tab

function AddStudentsTab({ day, seatsLeft, onAdded, setNotice }) {
  const [values, setValues] = useState({});
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Map()); // id -> name
  const [pick, setPick] = useState({ count: '', perCollege: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setQ(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const params = useMemo(() => {
    const p = new URLSearchParams(Object.entries(values).filter(([, v]) => v));
    if (q) p.set('q', q);
    return p;
  }, [values, q]);

  const { data: options } = useQuery({ queryKey: ['student-filters'], queryFn: () => api.get('/students/filters').then((r) => r.data) });
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['candidates', day._id, params.toString(), page],
    queryFn: () => api.get(`/days/${day._id}/candidates?${params}&page=${page}&limit=25`).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

  const toggle = (s) => {
    const next = new Map(selected);
    next.has(s._id) ? next.delete(s._id) : next.set(s._id, s.name);
    setSelected(next);
  };
  const pageIds = data?.items || [];
  const pageAllSelected = pageIds.length > 0 && pageIds.every((s) => selected.has(s._id));
  const togglePage = () => {
    const next = new Map(selected);
    pageIds.forEach((s) => (pageAllSelected ? next.delete(s._id) : next.set(s._id, s.name)));
    setSelected(next);
  };

  const randomPick = async () => {
    const count = Number(pick.count) || seatsLeft;
    if (count < 1) return;
    setBusy(true);
    try {
      const p = new URLSearchParams(params);
      p.set('count', String(Math.min(count, seatsLeft)));
      if (Number(pick.perCollege) > 0) p.set('perCollege', pick.perCollege);
      const { data: res } = await api.get(`/days/${day._id}/candidates/pick?${p}`);
      setSelected(new Map(res.ids.map((id) => [id, ''])));
      setNotice({ tone: 'info', text: `Randomly selected ${res.ids.length} of ${res.matched} matching students. Review and click “Add”.` });
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    setBusy(true);
    try {
      const { data: res } = await api.post(`/days/${day._id}/participants`, { studentIds: [...selected.keys()] });
      const skipped = res.skipped.map((s) => (s.name ? `${s.name} (${s.reason})` : s.reason)).join(', ');
      setNotice({ tone: res.skipped.length ? 'warn' : 'success', text: `${res.added} student(s) added to ${day.title}.${skipped ? ` Skipped: ${skipped}` : ''}` });
      setSelected(new Map());
      onAdded();
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const over = selected.size > seatsLeft;

  return (
    <>
      <div className="card mb-4 p-4">
        <SearchBox className="mb-3" value={search} onChange={setSearch} placeholder="Search name, phone, place…" />
        <StudentFilters
          options={options}
          values={values}
          statuses={ASSIGNABLE}
          primary={['college', 'course', 'interestedIn']}
          more={['department', 'year', 'yearOfPassing', 'place', 'status']}
          onChange={(k, v) => { setValues({ ...values, [k]: v }); setPage(1); }}
        />
        <div className="mt-4 flex flex-wrap items-end gap-3 rounded-lg bg-violet-50 p-3">
          <div className="text-sm font-medium text-violet-900">Random pick from these results:</div>
          <div className="w-28">
            <label className="label">How many</label>
            <input type="number" min="1" className="input py-1.5" placeholder={String(seatsLeft)} value={pick.count} onChange={(e) => setPick({ ...pick, count: e.target.value })} />
          </div>
          <div className="w-36">
            <label className="label">Max per college</label>
            <input type="number" min="0" className="input py-1.5" placeholder="No limit" value={pick.perCollege} onChange={(e) => setPick({ ...pick, perCollege: e.target.value })} />
          </div>
          <button className="btn-secondary py-1.5" disabled={busy || seatsLeft < 1} onClick={randomPick}>Pick randomly</button>
        </div>
      </div>

      <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="text-sm">
          <b>{selected.size}</b> selected · <span className={over ? 'font-medium text-red-600' : 'text-slate-600'}>{seatsLeft} seat(s) left</span>
          {selected.size > 0 && <button className="ml-3 text-violet-700 hover:underline" onClick={() => setSelected(new Map())}>Clear</button>}
        </div>
        <button className="btn-primary" disabled={!selected.size || over || busy} onClick={add}>
          {busy ? 'Working…' : `Add ${selected.size || ''} to ${day.title}`}
        </button>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-2.5 text-xs text-slate-500">
          {data ? `${data.total} students can be added` : ''}{isFetching && ' · updating…'} · Students who already completed the internship are never shown.
        </div>
        {isLoading ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th w-10"><input type="checkbox" checked={pageAllSelected} onChange={togglePage} /></th>
                  {['Name', 'College', 'Course', 'Year', 'Interested in', 'Place', 'Status'].map((h) => <th key={h} className="th">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((s) => (
                  <tr key={s._id} className={`cursor-pointer ${selected.has(s._id) ? 'bg-violet-50' : 'hover:bg-slate-50'}`} onClick={() => toggle(s)}>
                    <td className="td"><input type="checkbox" checked={selected.has(s._id)} onChange={() => toggle(s)} onClick={(e) => e.stopPropagation()} /></td>
                    <td className="td">
                      <div className="font-medium text-ink">{s.name}</div>
                      <div className="text-xs tabular-nums text-slate-500">{s.phone}</div>
                    </td>
                    <td className="td max-w-[200px] truncate" title={s.college?.name}>{s.college?.name}</td>
                    <td className="td">{s.course || <span className="rounded bg-amber-100 px-1 py-px text-[10px] font-semibold text-amber-800">No course</span>}{s.department && <div className="text-xs text-slate-500">{s.department}</div>}</td>
                    <td className="td whitespace-nowrap">{ordinalYear(s.year)}</td>
                    <td className="td">{s.interestedIn || '—'}</td>
                    <td className="td">{s.place || '—'}</td>
                    <td className="td">
                      <StatusBadge status={s.internshipStatus} />
                      {s.internshipStatus !== 'eligible' && <div className="mt-0.5 text-[11px] text-slate-400">missed earlier</div>}
                    </td>
                  </tr>
                ))}
                {!data.items.length && <tr><td colSpan={8} className="td py-10 text-center text-slate-400">No students match these filters</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination {...data} onChange={setPage} />}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ page

const SHOW_TEXT = { present: 'present', absent: 'absent', pending: 'not marked' };

export default function DayDetail() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const download = useDownload();
  // The tab lives in the URL, so Back from a student's profile returns to the same tab.
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || (isAdmin ? 'participants' : 'marks');
  const setTab = (key) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', key); return n; }, { replace: true });
  const [marksOpened, setMarksOpened] = useState(!isAdmin || tab === 'marks');
  // Which students the participants list shows, picked from the attendance numbers.
  const show = ATTENDANCE_KEYS.includes(params.get('show')) ? params.get('show') : 'all';
  const pickShow = (key) => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set('tab', 'participants');
      if (key === 'all' || key === show) n.delete('show'); else n.set('show', key);
      return n;
    }, { replace: true });
    requestAnimationFrame(() => document.getElementById('day-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const openTab = (key) => {
    if (key === 'marks') setMarksOpened(true);
    setTab(key);
  };
  const [missingConfirm, setMissingConfirm] = useState(0);
  const [editing, setEditing] = useState(false);
  const [notice, setNoticeState] = useState(null);
  const [pendingConfirm, setPendingConfirm] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const setNotice = (n) => setNoticeState(n);
  const { data: day, isLoading, error } = useQuery({ queryKey: ['day', id], queryFn: () => api.get(`/days/${id}`).then((r) => r.data) });
  // Students who said on the call they can come (admin, open days only).
  const { data: available } = useQuery({
    queryKey: ['day-available', id],
    queryFn: () => api.get(`/days/${id}/calls/available`).then((r) => r.data),
    enabled: Boolean(isAdmin && day && day.status !== 'completed'),
  });
  // Things to fix before scorecards go out: missing course, remarks, call follow-ups.
  const { data: warnings } = useQuery({
    queryKey: ['day-warnings', id],
    queryFn: () => api.get(`/days/${id}/warnings`).then((r) => r.data),
    enabled: Boolean(day),
  });

  const refresh = () => {
    ['day', 'participants', 'candidates', 'days', 'students', 'dashboard', 'student', 'day-available', 'day-warnings', 'warnings'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };

  if (isLoading) return <Spinner page />;
  if (error) return <div className="card p-6 text-red-700">{errorMessage(error)}</div>;

  const c = day.counts;
  const seatsLeft = Math.max(0, day.capacity - c.total);
  const locked = day.status === 'completed';

  const changeStatus = async (status, markPendingAbsent = false, allowMissingMarks = false) => {
    try {
      await api.patch(`/days/${id}/status`, { status, markPendingAbsent, allowMissingMarks });
      setPendingConfirm(0);
      setMissingConfirm(0);
      setNotice({ tone: 'success', text: status === 'completed' ? 'Internship day completed.' : `Day marked ${status}.` });
      refresh();
    } catch (err) {
      const { pending, missingMarks } = err?.response?.data?.details || {};
      if (pending) setPendingConfirm(pending);
      else if (missingMarks) setMissingConfirm(missingMarks);
      else setNotice({ tone: 'error', text: errorMessage(err) });
    }
  };

  const save = async (body) => {
    const { data } = await api.patch(`/days/${id}`, body);
    setEditing(false);
    setNotice({
      tone: 'success',
      text: data.rescored ? `Internship day updated. Scores recalculated for ${data.rescored} student${data.rescored > 1 ? 's' : ''}.` : 'Internship day updated.',
    });
    refresh();
  };

  const remove = async () => {
    try {
      await api.delete(`/days/${id}`);
      ['days', 'students', 'dashboard', 'candidates', 'student'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      navigate('/days');
    } catch (err) {
      setConfirmDelete(false);
      setNotice({ tone: 'error', text: errorMessage(err) });
    }
  };

  const dateStr = toInputDate(day.date);
  // A planned internship can be deleted until it actually takes place (no attendance yet).
  const canDelete = isAdmin && !locked && c.present + c.absent === 0;
  const isPast = dateStr < todayInput();

  return (
    <>
      <Link to="/days" className="text-sm text-violet-700 hover:underline">← All internship days</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="order-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-ink">{day.title}</h1>
            <DayStatusBadge status={day.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {formatDayLong(day.date)} · {day.venue} · Marks: Aptitude {day.maxMarks.aptitude}, GD {day.maxMarks.gd}, HR {day.maxMarks.hr}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Evaluators: {day.evaluators?.length ? day.evaluators.map((e) => e.name).join(', ') : <span className="text-slate-400">none assigned (admins can enter marks)</span>}
          </p>
          {day.notes && <p className="mt-1 text-sm text-slate-600">📝 {day.notes}</p>}
        </div>
        {/* Attendance at a glance: right under the title on phones, under the buttons on wider screens. */}
        <AttendanceSummary className="order-2 w-full md:order-3" counts={c} active={tab === 'participants' ? show : null} onPick={pickShow} />
        <div className="order-3 flex flex-wrap gap-2 md:order-2">
          <button className="btn-primary" onClick={() => download({
            url: `/reports/day/${id}/result-sheet.pdf`,
            fileName: `result-sheet-${slug(day.title)}.pdf`,
            title: 'Download result sheet (PDF)?',
            details: [
              `${day.title} · ${formatDayLong(day.date)}`,
              `Marks for all three rounds, total and score for ${c.present} present student${c.present === 1 ? '' : 's'}`,
              c.absent + c.pending > 0 ? `List of ${c.absent + c.pending} student(s) who did not attend` : null,
            ],
            note: c.present && c.scored < c.present ? `${c.present - c.scored} present student(s) don't have all three marks yet.` : null,
          })}>Result sheet (PDF)</button>
          <button className="btn-secondary" onClick={() => download({
            url: `/reports/day/${id}/result-sheet.xlsx`,
            fileName: `result-sheet-${slug(day.title)}.xlsx`,
            title: 'Download result sheet (XLSX)?',
            details: [
              `${day.title} · ${c.total} student${c.total === 1 ? '' : 's'}`,
              'Student details, attendance, marks for each round, total and score',
              'Opens in Excel or Google Sheets, ready to sort and filter',
            ],
          })}>Result sheet (XLSX)</button>
          {c.present > 0 && (
            <button className="btn-secondary" onClick={() => download({
              url: `/reports/day/${id}/scorecards.zip`,
              fileName: `scorecards-${slug(day.title)}.zip`,
              title: 'Download all scorecards (ZIP)?',
              details: [
                `${day.title} · one scorecard PDF for each present student with marks (up to ${c.present})`,
                'The same scorecard as each student’s own download, with their remarks and the common remarks',
                'Files are numbered in name order, e.g. 01-ananya-menon-3210.pdf',
              ],
              note: [
                c.scored < c.present
                  ? `${c.present - c.scored} present student(s) don't have all three marks yet: students with no marks are left out, and partly marked ones show “Incomplete”.`
                  : null,
                warnings?.counts.noRemarks ? `${warnings.counts.noRemarks} scorecard(s) have no personal remarks.` : null,
                warnings?.counts.scorecardNoCourse ? `${warnings.counts.scorecardNoCourse} student(s) have no course, so their scorecard shows no course.` : null,
                warnings && warnings.counts.scoredPresent && !warnings.counts.commonRemarks ? 'No common remarks are added for this day.' : null,
              ].filter(Boolean),
            })}>All scorecards (ZIP)</button>
          )}
          <button className="btn-secondary" onClick={() => download({
            url: `/days/${id}/participants.csv`,
            fileName: `internship-${dateStr}-participants.csv`,
            title: 'Download contact list (CSV)?',
            details: [
              `${c.total} student${c.total === 1 ? '' : 's'} assigned to ${day.title}`,
              'Name, phone, email, college, course and attendance',
            ],
            note: "Contains students' phone numbers and emails: share it only with staff who need it.",
          })}>Contact list (CSV)</button>
          {isAdmin && !editing && (
            <>
              {!locked && <Link className="btn-primary" to={`/students?calling=${id}`}>📞 Call students</Link>}
              {!locked && <button className="btn-secondary" onClick={() => setEditing(true)}>Edit</button>}
              {day.status === 'planned' && <button className="btn-secondary" onClick={() => changeStatus('ongoing')}>Start day</button>}
              {day.status !== 'completed' && (isPast || day.status === 'ongoing' || dateStr === todayInput()) && (
                <button className="btn-primary" onClick={() => changeStatus('completed')}>Complete day</button>
              )}
              {locked && <button className="btn-secondary" onClick={() => changeStatus('ongoing')}>Reopen</button>}
              {canDelete && !confirmDelete && (
                <button className="btn-danger-soft" onClick={() => setConfirmDelete(true)}>Delete internship</button>
              )}
            </>
          )}
        </div>
      </div>

      {notice && <Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice>}
      {confirmDelete && (
        <Notice tone="error" onClose={() => setConfirmDelete(false)}>
          <b>Delete {day.title}?</b>{' '}
          {c.total > 0
            ? `The ${c.total} assigned student(s) will be released back to their previous status, so they can be added to another day. `
            : ''}
          This can't be undone.
          <div className="mt-3 flex gap-2">
            <button className="btn-danger py-1.5" onClick={remove}>Yes, delete internship</button>
            <button className="btn-secondary py-1.5" onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        </Notice>
      )}
      {pendingConfirm > 0 && (
        <Notice tone="warn" onClose={() => setPendingConfirm(0)}>
          {pendingConfirm} student(s) have no attendance marked.{' '}
          <button className="font-semibold underline" onClick={() => changeStatus('completed', true, missingConfirm > 0)}>Mark them absent and complete the day</button>
          {' '}or mark attendance first. Absent students can be added to another day later.
        </Notice>
      )}

      {missingConfirm > 0 && (
        <Notice tone="warn" onClose={() => setMissingConfirm(0)}>
          {missingConfirm} present student(s) don't have all three marks yet, so they will have no total percentage.{' '}
          <button className="font-semibold underline" onClick={() => openTab('marks')}>Enter marks</button>
          {' '}or{' '}
          <button className="font-semibold underline" onClick={() => changeStatus('completed', true, true)}>complete anyway</button>.
        </Notice>
      )}

      {editing && <DayForm initial={day} marksEntered={day.marksEntered} onSubmit={save} onCancel={() => setEditing(false)} />}

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          ['Seats filled', `${c.total} / ${day.capacity}`, 'text-ink'],
          ['Marks pending', c.marksPending ?? c.present - c.scored, (c.marksPending ?? c.present - c.scored) ? 'text-amber-700' : 'text-slate-400', `${c.scored} of ${c.present} present marked`],
          ['Avg score', c.avgPercentage != null ? `${c.avgPercentage}%` : '—', 'text-violet-700'],
        ].map(([label, value, tone, hint]) => (
          <div key={label} className="card p-4">
            <div className="text-xs text-slate-500">{label}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
            {hint && <div className="mt-0.5 text-[11px] text-slate-400">{hint}</div>}
          </div>
        ))}
      </div>

      <WarningCards key={id} cards={warnings?.cards} />

      <div id="day-tabs" className="mb-4 flex scroll-mt-4 gap-1 overflow-x-auto shadow-[inset_0_-1px_0_#e2e8f0] [scrollbar-width:none]">
        {[
          ['participants', `Participants (${c.total})`],
          ['marks', `Enter marks (${c.scored} / ${c.total - c.absent})`],
          ...(isAdmin && !locked
            ? [
                ['calls', `Calls${available?.items?.length ? ` · ${available.items.length} available` : ''}`],
                ['add', `Add students${seatsLeft ? ` · ${seatsLeft} seats left` : ' · full'}`],
                ['file', 'Assign from Excel / CSV'],
              ]
            : []),
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => openTab(key)}
            className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${tab === key ? 'border-violet-700 text-violet-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* The marks sheet stays mounted once opened, so unsaved marks survive a tab switch. */}
      {marksOpened && (
        <div className={tab === 'marks' ? '' : 'hidden'}>
          <MarksSheet day={day} setNotice={setNotice} onSaved={refresh} />
        </div>
      )}
      {tab === 'marks' ? null : tab === 'calls' && isAdmin && !locked ? (
        <CallsTab day={day} seatsLeft={seatsLeft} available={available} setNotice={setNotice} onAdded={refresh} />
      ) : tab === 'add' && isAdmin && !locked ? (
        <AddStudentsTab day={day} seatsLeft={seatsLeft} setNotice={setNotice} onAdded={refresh} />
      ) : tab === 'file' && isAdmin && !locked ? (
        <AssignFromFile day={day} setNotice={setNotice} onAssigned={() => { refresh(); setTab('participants'); }} />
      ) : (
        <ParticipantsTab day={day} isAdmin={isAdmin} setNotice={setNotice} onChanged={refresh} onOpenMarks={() => openTab('marks')} show={show} onShowAll={() => pickShow('all')} />
      )}
    </>
  );
}
