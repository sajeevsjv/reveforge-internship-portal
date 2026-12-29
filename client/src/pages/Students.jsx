import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import Spinner from '../components/Spinner';
import { useAuth } from '../context/AuthContext';
import { ordinalYear } from '../utils/format';
import StudentFilters, { FILTER_DEFS, SearchBox } from '../components/StudentFilters';
import AddStudentDialog from '../components/AddStudentDialog';
import LogCallDrawer from '../components/LogCallDrawer';
import { CALL_TABS, CallOutcome, FollowUp, PhoneLinks } from '../components/callLabels';
import { formatDateTime, formatDay } from '../utils/format';
import WarningCards from '../components/WarningCards';
import CourseLine from '../components/CourseLine';

const MISSING_LABELS = { course: 'a course', interest: '“Interested in”', email: 'an email' };



export default function Students() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  };

  // Debounce the search box into the URL
  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('q') || '') !== search) update({ q: search });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data: filters } = useQuery({ queryKey: ['student-filters'], queryFn: () => api.get('/students/filters').then((r) => r.data) });
  const queryString = params.toString();
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['students', queryString],
    queryFn: () => api.get(`/students?${queryString}`).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

  const missing = MISSING_LABELS[params.get('missing')] ? params.get('missing') : '';
  const activeFilters = Object.keys(FILTER_DEFS).filter((k) => params.get(k)).length + (params.get('q') ? 1 : 0) + (missing ? 1 : 0);

  // Calling mode: ring students about one internship day and note whether they can come.
  const callingId = isAdmin ? params.get('calling') || '' : '';
  const callTab = params.get('call') || '';
  const { data: openDays } = useQuery({
    queryKey: ['days', 'upcoming'],
    queryFn: () => api.get('/days?when=upcoming').then((r) => r.data.items.filter((d) => d.status !== 'completed')),
    enabled: isAdmin,
  });
  const { data: callingDay } = useQuery({
    queryKey: ['day', callingId],
    queryFn: () => api.get(`/days/${callingId}`).then((r) => r.data),
    enabled: Boolean(callingId),
  });
  const [drawer, setDrawer] = useState(null); // { queue: students snapshot, index }
  const openCall = (index) => setDrawer({ queue: data.items, index });
  const drawerStudent = drawer?.queue[drawer.index];

  const hasFilters = activeFilters > 0;
  const { data: warnings } = useQuery({
    queryKey: ['warnings'],
    queryFn: () => api.get('/stats/warnings').then((r) => r.data.cards),
    enabled: !callingId,
  });
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        title="Students"
        subtitle="All students imported from colleges or added one by one"
        actions={isAdmin && (
          <>
            <Link className="btn-secondary" to="/import">Import students</Link>
            <button className="btn-primary" onClick={() => setAdding(true)}>+ Add student</button>
          </>
        )}
      />
      <AddStudentDialog open={adding} onClose={() => setAdding(false)} />
      {!callingId && !missing && <WarningCards cards={warnings} />}

      {isAdmin && (
        <div className={`card mb-4 p-3 sm:p-4 ${callingId ? 'border-violet-300 bg-violet-50/40' : ''}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="shrink-0 text-sm font-medium text-ink" htmlFor="calling-for">📞 Calling for</label>
            <select id="calling-for" className="input py-2 sm:max-w-xs" value={callingId} onChange={(e) => update({ calling: e.target.value, call: '' })}>
              <option value="">Not calling: show all students</option>
              {(openDays || []).map((d) => (
                <option key={d._id} value={d._id}>{formatDay(d.date)} · {Math.max(0, d.capacity - (d.counts?.total || 0))} seats left</option>
              ))}
            </select>
            {callingId && callingDay && (
              <div className="flex flex-1 flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
                <span>
                  <b className="text-ink">{callingDay.title}</b> · {Math.max(0, callingDay.capacity - callingDay.counts.total)} of {callingDay.capacity} seats left ·{' '}
                  <b className="text-emerald-700">{data?.callCounts?.available ?? '…'}</b> available
                </span>
                <span className="flex gap-3">
                  <Link className="font-medium text-violet-700 hover:underline" to={`/days/${callingId}?tab=calls`}>Add available students →</Link>
                  <button className="text-slate-500 hover:underline" onClick={() => update({ calling: '', call: '' })}>Stop calling</button>
                </span>
              </div>
            )}
            {!callingId && !openDays?.length && openDays && (
              <span className="text-xs text-slate-500">Create an internship day first, then call students for it.</span>
            )}
          </div>
          {callingId && (
            <div className="mt-3 flex gap-1 overflow-x-auto [scrollbar-width:none]">
              {CALL_TABS.map(([key, label]) => {
                const count = data?.callCounts?.[key || 'all'];
                if (key === 'wrong_number' && !count) return null;
                return (
                  <button key={key} onClick={() => update({ call: key })}
                    className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${callTab === key ? 'bg-violet-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-violet-50'}`}>
                    {label}{count !== undefined && <span className={`ml-1.5 tabular-nums ${callTab === key ? 'text-violet-100' : key === 'followup' && count ? 'font-semibold text-red-600' : 'text-slate-400'}`}>{count}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="card mb-4 space-y-3 p-3 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchBox className="flex-1" value={search} onChange={setSearch} placeholder="Search name, phone, email, place…" />
          <select className="input py-2 sm:w-44" value={params.get('sort') || 'newest'} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort">
            <option value="newest">Newest first</option>
            <option value="name">Name A–Z</option>
            <option value="-name">Name Z–A</option>
            <option value="year">Year ↑</option>
            <option value="-year">Year ↓</option>
          </select>
        </div>
        <StudentFilters options={filters} values={Object.fromEntries(params)} onChange={(k, v) => update({ [k]: v })} />
      </div>

      {missing && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <span>Showing students without {MISSING_LABELS[missing]}{missing === 'course' && isAdmin ? '. Open a student and click Edit to add it.' : '.'}</span>
          <button className="font-medium hover:underline" onClick={() => update({ missing: '' })}>Show all ✕</button>
        </div>
      )}

      <div className="mb-3 flex items-center justify-between gap-3 px-1 text-sm">
        <span className="text-slate-600">
          <b className="text-ink">{data ? data.total.toLocaleString('en-IN') : '…'}</b> {hasFilters ? 'matching' : 'total'} student{data?.total === 1 ? '' : 's'}
          {isFetching && <span className="ml-2 text-xs text-slate-400">updating…</span>}
        </span>
        {hasFilters && (
          <button className="font-medium text-violet-700 hover:underline" onClick={() => { setSearch(''); setParams(callingId ? { calling: callingId, ...(callTab && { call: callTab }) } : {}, { replace: true }); }}>
            Clear filters
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <Spinner />
        ) : (
          callingId ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Student</th>
                  <th className="th">College / Course</th>
                  <th className="th">Last call</th>
                  <th className="th">Remarks</th>
                  <th className="th">Follow-up</th>
                  <th className="th text-right">Call</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((s, idx) => {
                  const added = String(s.internship?.day || '') === String(callingId);
                  return (
                    <tr key={s._id} className="cursor-pointer transition hover:bg-violet-50/50" onClick={() => navigate(`/students/${s._id}`, { state: { from: { path: location.pathname + location.search, label: 'Back to calling' } } })}>
                      <td className="td">
                        <div className="font-medium text-ink">{s.name}</div>
                        <div className="text-xs"><PhoneLinks phone={s.phone} /></div>
                      </td>
                      <td className="td">
                        <div className="max-w-[220px] truncate" title={s.college?.name}>{s.college?.name}</div>
                        <div className="max-w-[220px] truncate text-xs text-slate-500"><CourseLine s={s} year /></div>
                      </td>
                      <td className="td">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CallOutcome call={s.call} />
                          {added && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700">Added ✓</span>}
                          {!added && s.internshipStatus === 'absent' && <StatusBadge status="absent" />}
                        </div>
                        {s.call && <div className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(s.call.at)}</div>}
                      </td>
                      <td className="td max-w-[260px] text-xs text-slate-600">
                        <div className="line-clamp-2 whitespace-pre-line" title={s.call?.remarks}>{s.call?.remarks || '—'}</div>
                        {s.call?.followUpRemarks && <div className="mt-0.5 line-clamp-1 text-slate-400" title={s.call.followUpRemarks}>Next: {s.call.followUpRemarks}</div>}
                      </td>
                      <td className="td"><FollowUp at={s.call?.followUpAt} /></td>
                      <td className="td text-right">
                        <button className="btn-secondary px-3 py-1.5 text-xs" onClick={(e) => { e.stopPropagation(); openCall(idx); }}>
                          {s.call ? 'Log call' : 'Call'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!data.items.length && (
                  <tr><td colSpan={6} className="td py-12 text-center text-slate-400">No students in this list{callTab ? '' : ' match these filters'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Student</th>
                  <th className="th">College / Course</th>
                  <th className="th">Year</th>
                  <th className="th hidden md:table-cell">Interested in</th>
                  <th className="th hidden xl:table-cell">Place</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((s) => (
                  <tr key={s._id} className="cursor-pointer transition hover:bg-violet-50/50" onClick={() => navigate(`/students/${s._id}`, { state: { from: { path: location.pathname + location.search, label: 'Back to students' } } })}>
                    <td className="td">
                      <div className="font-medium text-ink">{s.name}</div>
                      <div className="text-xs tabular-nums text-slate-500">{s.phone}</div>
                    </td>
                    <td className="td">
                      <div className="max-w-[260px] truncate" title={s.college?.name}>{s.college?.name}</div>
                      <div className="max-w-[260px] truncate text-xs text-slate-500"><CourseLine s={s} /></div>
                    </td>
                    <td className="td whitespace-nowrap">
                      {ordinalYear(s.year)}
                      {s.yearOfPassing && <div className="text-xs text-slate-500">Passing {s.yearOfPassing}</div>}
                    </td>
                    <td className="td hidden md:table-cell">{s.interestedIn || '—'}</td>
                    <td className="td hidden xl:table-cell">{s.place || '—'}</td>
                    <td className="td"><StatusBadge status={s.internshipStatus} /></td>
                  </tr>
                ))}
                {!data.items.length && (
                  <tr><td colSpan={6} className="td py-12 text-center text-slate-400">No students match these filters</td></tr>
                )}
              </tbody>
            </table>
          </div>
          )
        )}
        {data && <Pagination {...data} onChange={(p) => update({ page: String(p) })} />}
      </div>

      <LogCallDrawer
        open={Boolean(drawerStudent && callingDay)}
        student={drawerStudent}
        day={callingDay}
        hasNext={Boolean(drawer && drawer.index < drawer.queue.length - 1)}
        onNext={() => setDrawer((d) => ({ ...d, index: d.index + 1 }))}
        onClose={() => setDrawer(null)}
      />
    </>
  );
}
