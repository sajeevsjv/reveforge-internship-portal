import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import Spinner from '../components/Spinner';
import { useAuth } from '../context/AuthContext';
import { ordinalYear } from '../utils/format';
import StudentFilters, { FILTER_DEFS } from '../components/StudentFilters';


export default function Students() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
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

  return (
    <>
      <PageHeader
        title="Students"
        subtitle="Search by name, phone, email, place, course or department"
        actions={isAdmin && <Link className="btn-primary" to="/import">Import students</Link>}
      />

      <div className="card mb-4 p-4">
        <input className="input mb-3" placeholder="Search students…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <StudentFilters options={filters} values={Object.fromEntries(params)} onChange={(k, v) => update({ [k]: v })} />
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-slate-500">{data ? `${data.total} student${data.total === 1 ? '' : 's'} found` : ''}{isFetching && ' · updating…'}</span>
          <div className="flex items-center gap-3">
            <select className="input w-auto py-1.5" value={params.get('sort') || 'newest'} onChange={(e) => update({ sort: e.target.value })}>
              <option value="newest">Newest first</option>
              <option value="name">Name A–Z</option>
              <option value="-name">Name Z–A</option>
              <option value="year">Year ↑</option>
              <option value="-year">Year ↓</option>
            </select>
            {activeFilters > 0 && (
              <button className="text-violet-700 hover:underline" onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>
                Clear filters
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <Spinner />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px]">
              <thead className="bg-slate-50">
                <tr>
                  {['Name', 'Phone', 'College', 'Course', 'Department', 'Year', 'Passing', 'Interested in', 'Place', 'Status'].map((h) => (
                    <th key={h} className="th">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((s) => (
                  <tr key={s._id} className="cursor-pointer hover:bg-violet-50/50" onClick={() => navigate(`/students/${s._id}`)}>
                    <td className="td font-medium text-slate-900">
                      {s.name}
                      {s.email && <div className="text-xs font-normal text-slate-400">{s.email}</div>}
                    </td>
                    <td className="td tabular-nums">{s.phone}</td>
                    <td className="td max-w-[180px] truncate" title={s.college?.name}>{s.college?.name}</td>
                    <td className="td">{s.course}</td>
                    <td className="td">{s.department || '—'}</td>
                    <td className="td whitespace-nowrap">{ordinalYear(s.year)}</td>
                    <td className="td">{s.yearOfPassing || '—'}</td>
                    <td className="td">{s.interestedIn || '—'}</td>
                    <td className="td">{s.place || '—'}</td>
                    <td className="td"><StatusBadge status={s.internshipStatus} /></td>
                  </tr>
                ))}
                {!data.items.length && (
                  <tr><td colSpan={10} className="td py-10 text-center text-slate-400">No students match these filters</td></tr>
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
