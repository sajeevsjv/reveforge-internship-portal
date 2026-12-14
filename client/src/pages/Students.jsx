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

  const activeFilters = Object.keys(FILTER_DEFS).filter((k) => params.get(k)).length + (params.get('q') ? 1 : 0);

  const hasFilters = activeFilters > 0;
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

      <div className="mb-3 flex items-center justify-between gap-3 px-1 text-sm">
        <span className="text-slate-600">
          <b className="text-ink">{data ? data.total.toLocaleString('en-IN') : '…'}</b> {hasFilters ? 'matching' : 'total'} student{data?.total === 1 ? '' : 's'}
          {isFetching && <span className="ml-2 text-xs text-slate-400">updating…</span>}
        </span>
        {hasFilters && (
          <button className="font-medium text-violet-700 hover:underline" onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>
            Clear filters
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <Spinner />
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
                      <div className="max-w-[260px] truncate text-xs text-slate-500">{s.course}{s.department && ` · ${s.department}`}</div>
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
        )}
        {data && <Pagination {...data} onChange={(p) => update({ page: String(p) })} />}
      </div>
    </>
  );
}
