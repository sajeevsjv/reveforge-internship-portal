import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, downloadFile, errorMessage } from '../api/client';
import PageHeader from '../components/PageHeader';
import Pagination from '../components/Pagination';
import Spinner from '../components/Spinner';
import StudentFilters, { FILTER_DEFS } from '../components/StudentFilters';
import StatusBadge from '../components/StatusBadge';
import { formatDay, ordinalYear } from '../utils/format';
import { ROUNDS } from '../utils/scoring';

const SCORE_KEYS = ['day', 'from', 'to', 'minPercentage', 'maxPercentage', 'minAptitude', 'minGd', 'minHr', 'assessed'];

function Stat({ label, value }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value ?? '—'}</div>
    </div>
  );
}

export default function Reports() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [downloading, setDownloading] = useState('');
  const [error, setError] = useState('');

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

  const download = async (kind) => {
    setDownloading(kind);
    setError('');
    try {
      await downloadFile(`/reports/students.${kind}?${exportQs}`, `student-assessment-report.${kind}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDownloading('');
    }
  };

  const active = [...Object.keys(FILTER_DEFS), ...SCORE_KEYS, 'q'].filter((k) => params.get(k)).length;
  const s = data?.summary;
  const num = (key, placeholder) => (
    <input type="number" min="0" step="0.5" className="input" placeholder={placeholder} value={params.get(key) || ''} onChange={(e) => update({ [key]: e.target.value })} />
  );

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Search students by their details and assessment marks, then download the result as PDF or Excel."
        actions={
          <>
            <button className="btn-secondary" disabled={!!downloading || !data?.total} onClick={() => download('xlsx')}>
              {downloading === 'xlsx' ? 'Preparing…' : 'Download Excel'}
            </button>
            <button className="btn-primary" disabled={!!downloading || !data?.total} onClick={() => download('pdf')}>
              {downloading === 'pdf' ? 'Preparing…' : 'Download PDF'}
            </button>
          </>
        }
      />
      {error && <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="card mb-4 p-4">
        <input className="input mb-3" placeholder="Search by name, phone, email, place, course…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <StudentFilters options={filters} values={Object.fromEntries(params)} onChange={(k, v) => update({ [k]: v })} />

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 md:grid-cols-4 xl:grid-cols-9">
          <div className="col-span-2">
            <label className="label">Internship</label>
            <select className="input" value={params.get('day') || ''} onChange={(e) => update({ day: e.target.value, from: '', to: '' })}>
              <option value="">Any internship</option>
              {days?.items.map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Internship from</label>
            <input type="date" className="input" disabled={!!params.get('day')} value={params.get('from') || ''} onChange={(e) => update({ from: e.target.value })} />
          </div>
          <div>
            <label className="label">Internship to</label>
            <input type="date" className="input" disabled={!!params.get('day')} value={params.get('to') || ''} onChange={(e) => update({ to: e.target.value })} />
          </div>
          <div><label className="label">Score % from</label>{num('minPercentage', '0')}</div>
          <div><label className="label">Score % to</label>{num('maxPercentage', '100')}</div>
          <div><label className="label">Min aptitude</label>{num('minAptitude', 'Any')}</div>
          <div><label className="label">Min GD</label>{num('minGd', 'Any')}</div>
          <div><label className="label">Min HR</label>{num('minHr', 'Any')}</div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <label className="flex items-center gap-2 text-slate-700">
            <input type="checkbox" checked={params.get('assessed') === 'true'} onChange={(e) => update({ assessed: e.target.checked ? 'true' : '' })} />
            Only students with all three marks
          </label>
          <div className="flex items-center gap-3">
            <span className="text-slate-500">{data ? `${data.total} student${data.total === 1 ? '' : 's'}` : ''}{isFetching && ' · updating…'}</span>
            <select className="input w-auto py-1.5" value={params.get('sort') || '-percentage'} onChange={(e) => update({ sort: e.target.value })}>
              <option value="-percentage">Highest score first</option>
              <option value="percentage">Lowest score first</option>
              <option value="-aptitude">Highest aptitude</option>
              <option value="-gd">Highest GD</option>
              <option value="-hr">Highest HR</option>
              <option value="-date">Latest internship</option>
              <option value="name">Name A–Z</option>
            </select>
            {active > 0 && (
              <button className="text-violet-700 hover:underline" onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>Clear filters</button>
            )}
          </div>
        </div>
      </div>

      {s && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          <Stat label="Students" value={s.students} />
          <Stat label="Assessed" value={s.assessed} />
          <Stat label="Average score" value={s.avgPercentage != null ? `${s.avgPercentage}%` : null} />
          <Stat label="Highest" value={s.maxPercentage != null ? `${s.maxPercentage}%` : null} />
          <Stat label="Lowest" value={s.minPercentage != null ? `${s.minPercentage}%` : null} />
          <Stat label="Avg aptitude" value={s.avgAptitude} />
          <Stat label="Avg GD" value={s.avgGd} />
          <Stat label="Avg HR" value={s.avgHr} />
        </div>
      )}

      <div className="card overflow-hidden">
        {isLoading ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px]">
              <thead className="bg-slate-50">
                <tr>
                  {['Name', 'College', 'Course', 'Year', 'Internship', 'Aptitude', 'GD', 'HR', 'Total', '%'].map((h, i) => (
                    <th key={h} className={`th ${i >= 5 ? 'text-right' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((st) => {
                  const i = st.internship;
                  const day = i?.day;
                  return (
                    <tr key={st._id} className="cursor-pointer hover:bg-violet-50/50" onClick={() => navigate(`/students/${st._id}`)}>
                      <td className="td">
                        <div className="font-medium text-slate-900">{st.name}</div>
                        <div className="text-xs tabular-nums text-slate-500">{st.phone}</div>
                      </td>
                      <td className="td max-w-[200px] truncate" title={st.college?.name}>{st.college?.name}</td>
                      <td className="td">{st.course}{st.department && <div className="text-xs text-slate-500">{st.department}</div>}</td>
                      <td className="td whitespace-nowrap">{ordinalYear(st.year)}</td>
                      <td className="td whitespace-nowrap">
                        {day ? formatDay(day.date) : <StatusBadge status={st.internshipStatus} />}
                        {day && i.attendance !== 'present' && <div className="text-xs capitalize text-amber-600">{i.attendance}</div>}
                      </td>
                      {ROUNDS.map((r) => (
                        <td key={r} className="td text-right tabular-nums">
                          {i?.[r]?.marks != null ? <>{i[r].marks}<span className="text-xs text-slate-400">/{day.maxMarks[r]}</span></> : '—'}
                        </td>
                      ))}
                      <td className="td text-right font-medium tabular-nums">{i?.total ?? '—'}</td>
                      <td className="td text-right font-semibold tabular-nums text-violet-700">{i?.percentage != null ? `${i.percentage}%` : '—'}</td>
                    </tr>
                  );
                })}
                {!data.items.length && <tr><td colSpan={10} className="td py-10 text-center text-slate-400">No students match these filters</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination {...data} onChange={(p) => update({ page: String(p) })} />}
      </div>
    </>
  );
}
