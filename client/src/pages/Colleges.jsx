import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import PageHeader from '../components/PageHeader';
import Spinner from '../components/Spinner';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';

const REFRESH = ['colleges', 'college-match', 'students', 'student-filters', 'dashboard', 'candidates', 'student'];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function Row({ college, isAdmin, onMerge, onDelete }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(null);
  const save = useMutation({
    mutationFn: (body) => api.patch(`/colleges/${college._id}`, body),
    onSuccess: () => {
      setEdit(null);
      REFRESH.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
  });
  const st = college.stats;
  const dupes = college.possibleDuplicates || [];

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
            {save.isError && <span className="w-full text-sm text-red-600">{errorMessage(save.error)}</span>}
          </form>
        </td>
      </tr>
    );
  }
  return (
    <tr className={dupes.length ? 'bg-amber-50/40' : ''}>
      <td className="td font-medium text-ink">
        <Link className="hover:text-violet-700" to={`/students?college=${college._id}`}>{college.name}</Link>
        {college.contactPerson && <div className="text-xs font-normal text-slate-400">{college.contactPerson} {college.contactPhone}</div>}
        {dupes.length > 0 && (
          <div className="mt-1 text-xs font-normal text-amber-700">
            Possible duplicate of {dupes.map((d) => d.name).join(', ')}
            {isAdmin && (
              <> · <button className="font-semibold text-violet-700 hover:underline" onClick={() => onMerge(college)}>Merge</button></>
            )}
          </div>
        )}
        {college.aliases?.length > 0 && (
          <div className="text-xs font-normal text-slate-400" title="Imports using these spellings are added to this college">
            Also matches {plural(college.aliases.length, 'other spelling')}
          </div>
        )}
      </td>
      <td className="td">{college.city || '—'}</td>
      <td className="td text-right tabular-nums">{st.total}</td>
      <td className="td text-right tabular-nums text-emerald-700">{st.eligible || 0}</td>
      <td className="td text-right tabular-nums text-violet-700">{st.completed || 0}</td>
      <td className="td whitespace-nowrap text-right text-sm">
        {isAdmin && (
          <span className="inline-flex gap-3">
            <button className="text-violet-700 hover:underline" onClick={() => setEdit(college)}>Edit</button>
            <button className="text-violet-700 hover:underline" onClick={() => onMerge(college)}>Merge</button>
            {st.total === 0 && <button className="link-danger" onClick={() => onDelete(college)}>Delete</button>}
          </span>
        )}
      </td>
    </tr>
  );
}

/** Pick which colleges are the same, and which name to keep. */
function MergeDialog({ start, colleges, onClose, onDone }) {
  const [included, setIncluded] = useState(() => new Set([start._id, ...(start.possibleDuplicates || []).map((d) => d._id)]));
  const [keepId, setKeepId] = useState(start._id);
  const [search, setSearch] = useState('');
  const merge = useMutation({
    mutationFn: () => api.post(`/colleges/${keepId}/merge`, { sources: [...included].filter((id) => id !== keepId) }).then((r) => r.data),
    onSuccess: onDone,
  });

  const byId = useMemo(() => new Map(colleges.map((c) => [c._id, c])), [colleges]);
  const q = search.trim().toLowerCase();
  const suggested = new Set((start.possibleDuplicates || []).map((d) => d._id));
  const list = colleges
    .filter((c) => included.has(c._id) || suggested.has(c._id) || (q && c.name.toLowerCase().includes(q)))
    .sort((a, b) => (a._id === start._id ? -1 : b._id === start._id ? 1 : Number(suggested.has(b._id)) - Number(suggested.has(a._id))));

  const toggle = (id) => {
    const next = new Set(included);
    if (next.has(id)) {
      next.delete(id);
      if (keepId === id) setKeepId([...next][0] || start._id);
    } else next.add(id);
    setIncluded(next);
  };
  const sources = [...included].filter((id) => id !== keepId).map((id) => byId.get(id)).filter(Boolean);
  const moving = sources.reduce((n, c) => n + c.stats.total, 0);
  const keep = byId.get(keepId);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={() => !merge.isPending && onClose()} />
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="bg-brand-gradient h-1.5" />
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold">Merge colleges</h2>
          <p className="mt-1 text-sm text-slate-500">
            Tick the colleges that are the same, and choose the name to keep. Their students move to that college, and the other spellings are remembered so later imports land in the right place.
          </p>
        </div>
        <div className="overflow-y-auto px-6 py-4">
          <input className="input mb-3" placeholder="Search for another college to add…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-500">
                <th className="pb-2 font-medium">Same college</th>
                <th className="pb-2 font-medium">Name</th>
                <th className="pb-2 text-right font-medium">Students</th>
                <th className="pb-2 text-center font-medium">Keep this name</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((c) => (
                <tr key={c._id} className={included.has(c._id) ? '' : 'text-slate-400'}>
                  <td className="py-2"><input type="checkbox" checked={included.has(c._id)} onChange={() => toggle(c._id)} /></td>
                  <td className="py-2 pr-3">
                    <span className="font-medium">{c.name}</span>
                    {c.city && <span className="text-slate-400"> · {c.city}</span>}
                    {suggested.has(c._id) && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">suggested</span>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{c.stats.total}</td>
                  <td className="py-2 text-center">
                    <input type="radio" name="keep" disabled={!included.has(c._id)} checked={keepId === c._id} onChange={() => setKeepId(c._id)} />
                  </td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={4} className="py-4 text-center text-slate-400">No colleges match.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 px-6 py-4">
          {merge.isError && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(merge.error)}</p>}
          <p className="mb-3 text-sm text-slate-600">
            {sources.length
              ? <>Merge {plural(sources.length, 'college')} into <b>{keep?.name}</b>: {plural(moving, 'student')} will move. This can’t be undone.</>
              : 'Tick at least one other college to merge.'}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button className="btn-secondary" disabled={merge.isPending} onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={!sources.length || merge.isPending} onClick={() => merge.mutate()}>
              {merge.isPending ? 'Merging…' : `Merge into “${keep?.name || ''}”`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Colleges() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['colleges'], queryFn: () => api.get('/colleges').then((r) => r.data.items) });
  const [merging, setMerging] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState(null);

  const refresh = () => REFRESH.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const del = useMutation({
    mutationFn: (c) => api.delete(`/colleges/${c._id}`),
    onSuccess: (_r, c) => {
      setDeleting(null);
      setNotice({ tone: 'success', text: `${c.name} deleted.` });
      refresh();
    },
    onError: (err) => {
      setDeleting(null);
      setNotice({ tone: 'error', text: errorMessage(err) });
    },
  });

  const items = data || [];
  const dupCount = items.filter((c) => c.possibleDuplicates?.length).length;
  const emptyCount = items.filter((c) => !c.stats.total).length;

  return (
    <>
      <PageHeader title="Colleges" subtitle="Colleges are created automatically when you import or add students" />
      {notice && (
        <div className={`mb-4 flex items-start justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${notice.tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
          <span>{notice.text}</span>
          <button className="opacity-60 hover:opacity-100" onClick={() => setNotice(null)}>✕</button>
        </div>
      )}
      {isAdmin && (dupCount > 0 || emptyCount > 0) && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {dupCount > 0 && <>{plural(dupCount, 'college')} look like duplicates (highlighted). Use <b>Merge</b> to combine them. </>}
          {emptyCount > 0 && <>{plural(emptyCount, 'college')} {emptyCount === 1 ? 'has' : 'have'} no students and can be deleted.</>}
        </div>
      )}
      <div className="card overflow-hidden">
        {isLoading ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">College</th><th className="th">City</th>
                  <th className="th text-right">Students</th><th className="th text-right">Eligible</th>
                  <th className="th text-right">Completed</th><th className="th" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((c) => (
                  <Row key={c._id} college={c} isAdmin={isAdmin} onMerge={setMerging} onDelete={setDeleting} />
                ))}
                {!items.length && <tr><td className="td text-slate-400" colSpan={6}>No colleges yet</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {merging && (
        <MergeDialog
          start={merging}
          colleges={items}
          onClose={() => setMerging(null)}
          onDone={(r) => {
            setMerging(null);
            setNotice({ tone: 'success', text: `Merged ${plural(r.merged, 'college')} into ${r.college.name}. ${plural(r.movedStudents, 'student')} moved.` });
            refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        danger
        title={deleting ? `Delete ${deleting.name}?` : ''}
        confirmLabel="Delete college"
        busy={del.isPending}
        onConfirm={() => del.mutate(deleting)}
        onCancel={() => setDeleting(null)}
      >
        This college has no students. It will be removed from the college list.
      </ConfirmDialog>
    </>
  );
}
