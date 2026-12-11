import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import PageHeader from '../components/PageHeader';
import Spinner from '../components/Spinner';
import { useAuth } from '../context/AuthContext';

function Row({ college, isAdmin }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(null);
  const save = useMutation({
    mutationFn: (body) => api.patch(`/colleges/${college._id}`, body),
    onSuccess: () => {
      setEdit(null);
      ['colleges', 'students', 'student-filters', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
  });
  const st = college.stats;

  if (edit) {
    return (
      <tr>
        <td className="td" colSpan={6}>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(edit); }}>
            {['name', 'city', 'contactPerson', 'contactPhone'].map((f) => (
              <div key={f} className={f === 'name' ? 'w-full sm:min-w-[280px] sm:flex-1' : 'w-full sm:w-44'}>
                <label className="label capitalize">{f.replace(/([A-Z])/g, ' $1')}</label>
                <input className="input" value={edit[f] || ''} onChange={(e) => setEdit({ ...edit, [f]: e.target.value })} />
              </div>
            ))}
            <button className="btn-primary" disabled={save.isPending}>Save</button>
            <button type="button" className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
            {save.isError && <span className="text-sm text-red-600">{errorMessage(save.error)}</span>}
          </form>
        </td>
      </tr>
    );
  }
  return (
    <tr>
      <td className="td font-medium text-ink">
        <Link className="hover:text-violet-700" to={`/students?college=${college._id}`}>{college.name}</Link>
        {college.contactPerson && <div className="text-xs font-normal text-slate-400">{college.contactPerson} {college.contactPhone}</div>}
      </td>
      <td className="td">{college.city || '—'}</td>
      <td className="td text-right tabular-nums">{st.total}</td>
      <td className="td text-right tabular-nums text-emerald-700">{st.eligible || 0}</td>
      <td className="td text-right tabular-nums text-violet-700">{st.completed || 0}</td>
      <td className="td text-right">{isAdmin && <button className="text-sm text-violet-700 hover:underline" onClick={() => setEdit(college)}>Edit</button>}</td>
    </tr>
  );
}

export default function Colleges() {
  const { isAdmin } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['colleges'], queryFn: () => api.get('/colleges').then((r) => r.data.items) });

  return (
    <>
      <PageHeader title="Colleges" subtitle="Colleges are created automatically when you import students" />
      <div className="card overflow-hidden">
        {isLoading ? <Spinner /> : (
          <table className="w-full">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">College</th><th className="th">City</th>
                <th className="th text-right">Students</th><th className="th text-right">Eligible</th>
                <th className="th text-right">Completed</th><th className="th" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((c) => <Row key={c._id} college={c} isAdmin={isAdmin} />)}
              {!data.length && <tr><td className="td text-slate-400" colSpan={6}>No colleges yet</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
