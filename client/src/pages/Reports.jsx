import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useDownload } from '../components/DownloadDialog';
import PageHeader from '../components/PageHeader';
import Pagination from '../components/Pagination';
import Spinner from '../components/Spinner';
import StudentFilters, { FILTER_DEFS, SearchBox } from '../components/StudentFilters';
import StatusBadge from '../components/StatusBadge';
import ScorePill from '../components/ScorePill';
import { formatDay, ordinalYear } from '../utils/format';
import { ROUNDS, ROUND_SHORT } from '../utils/scoring';
import { useAuth } from '../context/AuthContext';
import { CALL_TABS, CallOutcome, FollowUp } from '../components/callLabels';
import CourseLine from '../components/CourseLine';

const SCORE_KEYS = ['day', 'from', 'to', 'minPercentage', 'maxPercentage', 'minAptitude', 'minGd', 'minHr', 'assessed', 'callStatus'];

function Stat({ label, value, hint, tone = 'text-ink' }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value ?? '—'}</div>
      {hint && <div className="text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

export default function Reports() {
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

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('q') || '') !== search) update({ q: search });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data: filters } = useQuery({ queryKey: ['student-filters'], queryFn: () => api.get('/students/filters').then((r) => r.data) });
  const { data: days } = useQuery({ queryKey: ['days', ''], queryFn: () => api.get('/days').then((r) => r.data) });
  // What each download can include (call fields are for admins only).
  const { data: fieldChoices } = useQuery({ queryKey: ['report-fields', isAdmin], queryFn: () => api.get('/reports/fields').then((r) => r.data), staleTime: Infinity });

  const qs = params.toString();
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['report', qs],
    queryFn: () => api.get(`/reports/students?${qs}`).then((r) => r.data),
    placeholderData: keepPreviousData,
  });

  const exportQs = (() => {
    const p = new URLSearchParams(params);
    p.delete('page');
    return p.toString();
  })();

  const confirmDownload = useDownload();
  const FORMAT_NAME = { pdf: 'PDF', xlsx: 'Excel', csv: 'CSV' };
  const download = (kind) => {
    const total = data?.total || 0;
    const filtered = [...Object.keys(FILTER_DEFS), ...SCORE_KEYS, 'q'].some((k) => params.get(k));
    const limit = kind === 'pdf' ? 2000 : 20000;
    confirmDownload({
      url: `/reports/students.${kind}?${exportQs}`,
      fileName: `student-assessment-report.${kind}`,
      title: `Download assessment report (${FORMAT_NAME[kind]})?`,
      details: [
        `${total.toLocaleString('en-IN')} student${total === 1 ? '' : 's'} ${filtered ? 'matching your filters' : '(no filters applied)'}`,
        'Sorted the same way as on screen',
        kind === 'pdf' ? 'Untick the columns you don\'t need; the table is resized to fit' : 'Untick the fields you don\'t need',
      ],
      fields: kind === 'pdf' ? fieldChoices?.pdf : fieldChoices?.table,
      note: total > limit ? `The ${FORMAT_NAME[kind]} file lists the first ${limit.toLocaleString('en-IN')} students.${kind === 'pdf' ? ' Use CSV or Excel for the full list.' : ''}` : null,
    });
  };

  const active = [...Object.keys(FILTER_DEFS), ...SCORE_KEYS, 'q'].filter((k) => params.get(k)).length;
  const s = data?.summary;
  const num = (key, placeholder) => (
    <input type="number" min="0" step="0.5" className="input" placeholder={placeholder} value={params.get(key) || ''} onChange={(e) => update({ [key]: e.target.value })} />
  );
  // A score typed into the link that isn't one of the steps still shows as chosen.
  const scoreSteps = (() => {
    const steps = [90, 80, 70, 60, 50, 40];
    const cur = Number(params.get('minPercentage'));
    return params.get('minPercentage') && Number.isFinite(cur) && !steps.includes(cur) ? [...steps, cur].sort((a, b) => b - a) : steps;
  })();
  const extraActive = ['from', 'to', 'maxPercentage', 'minAptitude', 'minGd', 'minHr', 'assessed'].filter((k) => params.get(k)).length;

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Find students by score and download the results."
        actions={
          <>
            <button className="btn-secondary" disabled={!data?.total || !fieldChoices} onClick={() => download('csv')}>CSV</button>
            <button className="btn-secondary" disabled={!data?.total || !fieldChoices} onClick={() => download('xlsx')}>Excel</button>
            <button className="btn-primary" disabled={!data?.total || !fieldChoices} onClick={() => download('pdf')}>PDF report</button>
          </>
        }
      />

      <div className="card mb-4 space-y-3 p-3 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchBox className="flex-1" value={search} onChange={setSearch} placeholder="Search name, phone, place…" />
          <select className="input py-2 sm:w-52" value={params.get('sort') || '-percentage'} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort">
            <option value="-percentage">Highest score first</option>
            <option value="percentage">Lowest score first</option>
            <option value="-aptitude">Highest aptitude</option>
            <option value="-gd">Highest GD</option>
            <option value="-hr">Highest HR</option>
            <option value="-date">Latest internship</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        <StudentFilters
          options={filters}
          values={Object.fromEntries(params)}
          onChange={(k, v) => update({ [k]: v })}
          primary={['college']}
          more={['course', 'department', 'year', 'yearOfPassing', 'interestedIn', 'place', 'status']}
          extraActive={extraActive}
          leading={
            <>
              <select
                aria-label="Internship"
                className={`input py-1.5 sm:w-auto sm:min-w-[190px] ${params.get('day') ? 'border-violet-400 bg-violet-50 text-violet-800' : ''}`}
                value={params.get('day') || ''}
                onChange={(e) => update({ day: e.target.value, from: '', to: '' })}
              >
                <option value="">All internships</option>
                {days?.items.map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}
              </select>
              <select
                aria-label="Overall score"
                className={`input py-1.5 sm:w-auto ${params.get('minPercentage') ? 'border-violet-400 bg-violet-50 text-violet-800' : ''}`}
                value={params.get('minPercentage') || ''}
                onChange={(e) => update({ minPercentage: e.target.value })}
              >
                <option value="">Any overall score</option>
                {scoreSteps.map((n) => <option key={n} value={n}>Score {n}% and above</option>)}
              </select>
              {isAdmin && (
                <select
                  aria-label="Last call"
                  className={`input py-1.5 sm:w-auto ${params.get('callStatus') ? 'border-violet-400 bg-violet-50 text-violet-800' : ''}`}
                  value={params.get('callStatus') || ''}
                  onChange={(e) => update({ callStatus: e.target.value })}
                >
                  <option value="">Any call status</option>
                  {CALL_TABS.filter(([k]) => k).map(([k, label]) => <option key={k} value={k}>Last call: {label}</option>)}
                </select>
              )}
            </>
          }
          extraMore={
            <>
              <div><label className="label">Internship from</label><input type="date" className="input" disabled={!!params.get('day')} value={params.get('from') || ''} onChange={(e) => update({ from: e.target.value })} /></div>
              <div><label className="label">Internship to</label><input type="date" className="input" disabled={!!params.get('day')} value={params.get('to') || ''} onChange={(e) => update({ to: e.target.value })} /></div>
              <div><label className="label">Score % up to</label>{num('maxPercentage', '100')}</div>
              <div><label className="label">Min aptitude</label>{num('minAptitude', 'Any')}</div>
              <div><label className="label">Min GD</label>{num('minGd', 'Any')}</div>
              <div><label className="label">Min HR</label>{num('minHr', 'Any')}</div>
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
                <input type="checkbox" checked={params.get('assessed') === 'true'} onChange={(e) => update({ assessed: e.target.checked ? 'true' : '' })} />
                Only fully assessed students
              </label>
            </>
          }
        />
      </div>

      {s && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Students" value={s.students?.toLocaleString('en-IN')} hint={isFetching ? 'updating…' : active ? 'matching filters' : 'in total'} />
          <Stat label="Assessed (all 3 rounds)" value={s.assessed} />
          <Stat label="Average score" value={s.avgPercentage != null ? `${s.avgPercentage}%` : null} tone="text-violet-700" />
          <Stat label="Highest score" value={s.maxPercentage != null ? `${s.maxPercentage}%` : null} tone="text-emerald-700" />
        </div>
      )}
      {active > 0 && (
        <div className="mb-3 flex justify-end px-1 text-sm">
          <button className="font-medium text-violet-700 hover:underline" onClick={() => { setSearch(''); setParams(params.get('sort') ? { sort: params.get('sort') } : {}, { replace: true }); }}>Clear filters</button>
        </div>
      )}

      <div className="card overflow-hidden">
        {isLoading ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Student</th>
                  <th className="th">College / Course</th>
                  <th className="th">Internship</th>
                  {ROUNDS.map((r) => <th key={r} className="th hidden text-right md:table-cell">{ROUND_SHORT[r]}</th>)}
                  <th className="th text-right">Total</th>
                  <th className="th text-right">Score</th>
                  {isAdmin && <th className="th">Last call</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((st) => {
                  const i = st.internship;
                  const day = i?.day;
                  return (
                    <tr key={st._id} className="cursor-pointer transition hover:bg-violet-50/50" onClick={() => navigate(`/students/${st._id}`, { state: { from: { path: location.pathname + location.search, label: 'Back to reports' } } })}>
                      <td className="td">
                        <div className="font-medium text-ink">{st.name}</div>
                        <div className="text-xs tabular-nums text-slate-500">{st.phone}</div>
                      </td>
                      <td className="td">
                        <div className="max-w-[240px] truncate" title={st.college?.name}>{st.college?.name}</div>
                        <div className="max-w-[240px] truncate text-xs text-slate-500"><CourseLine s={{ course: st.course, year: st.year }} year /></div>
                      </td>
                      <td className="td whitespace-nowrap">
                        {day ? formatDay(day.date) : <StatusBadge status={st.internshipStatus} />}
                        {day && i.attendance !== 'present' && <div className="text-xs capitalize text-amber-600">{i.attendance === 'pending' ? 'Attendance pending' : i.attendance}</div>}
                      </td>
                      {ROUNDS.map((r) => (
                        <td key={r} className="td hidden text-right tabular-nums md:table-cell">
                          {i?.[r]?.marks != null ? <>{i[r].marks}<span className="text-xs text-slate-400">/{day.maxMarks[r]}</span></> : '—'}
                        </td>
                      ))}
                      <td className="td text-right font-medium tabular-nums">{i?.total ?? '—'}</td>
                      <td className="td text-right">
                        {i?.percentage != null ? <ScorePill value={i.percentage} /> : <span className="text-slate-400">—</span>}
                      </td>
                      {isAdmin && (
                        <td className="td">
                          <CallOutcome call={st.call} />
                          {st.call?.day && <div className="mt-0.5 whitespace-nowrap text-[11px] text-slate-400">for {formatDay(st.call.day.date, { day: 'numeric', month: 'short' })}</div>}
                          {st.call?.remarks && <div className="mt-0.5 max-w-[200px] truncate text-xs text-slate-500" title={st.call.remarks}>{st.call.remarks}</div>}
                          {st.call?.followUpAt && !['available', 'not_available'].includes(st.call.availability) && st.call.status !== 'wrong_number' && <div className="mt-0.5"><FollowUp at={st.call.followUpAt} /></div>}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {!data.items.length && <tr><td colSpan={isAdmin ? 9 : 8} className="td py-12 text-center text-slate-400">No students match these filters</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination {...data} onChange={(p) => update({ page: String(p) })} />}
      </div>
    </>
  );
}
