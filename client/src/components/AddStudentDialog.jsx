import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';

const EMPTY = {
  name: '', phone: '', email: '', collegeName: '', course: '', department: '',
  year: '', yearOfPassing: '', interestedIn: '', place: '',
};

/** Popup form to add one student (the single-entry version of Import students). */
export default function AddStudentDialog({ open, onClose }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [added, setAdded] = useState(null); // last student saved, for the success banner
  const firstRef = useRef(null);

  const { data: colleges } = useQuery({
    queryKey: ['colleges'],
    queryFn: () => api.get('/colleges').then((r) => r.data.items),
    enabled: open,
  });
  // Ask the server which college a typed name is: it knows abbreviations ("Govt" = "Government")
  // and spellings merged earlier, and suggests similar colleges ("Did you mean …?").
  const [collegeQuery, setCollegeQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setCollegeQuery(form.collegeName.trim()), 300);
    return () => clearTimeout(t);
  }, [form.collegeName]);
  const { data: collegeCheck, isFetching: checkingCollege } = useQuery({
    queryKey: ['college-match', collegeQuery],
    queryFn: () => api.get('/colleges/match', { params: { name: collegeQuery } }).then((r) => r.data),
    enabled: open && Boolean(collegeQuery),
    staleTime: 30_000,
  });
  const settled = collegeQuery === form.collegeName.trim() && !checkingCollege;
  const collegeMatch = settled && collegeCheck?.match;
  const collegeSimilar = settled && !collegeCheck?.match ? collegeCheck?.similar || [] : [];

  const save = useMutation({
    mutationFn: (body) => api.post('/students', body).then((r) => r.data),
    onSuccess: (student) => {
      ['students', 'student-filters', 'colleges', 'college-match', 'dashboard', 'candidates', 'warnings'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      setAdded(student);
      // Keep college/course/year filled: the next student is usually from the same batch.
      setForm((f) => ({ ...EMPTY, collegeName: f.collegeName, course: f.course, department: f.department, year: f.year, yearOfPassing: f.yearOfPassing }));
      firstRef.current?.focus();
    },
  });

  useEffect(() => {
    if (!open) return undefined;
    setForm(EMPTY);
    setAdded(null);
    save.reset();
    setTimeout(() => firstRef.current?.focus(), 50);
    const onKey = (e) => { if (e.key === 'Escape' && !save.isPending) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    setAdded(null);
    const body = { ...form };
    if (collegeMatch) { body.college = collegeMatch._id; delete body.collegeName; }
    save.mutate(body);
  };
  const duplicate = save.error?.response?.status === 409 ? save.error.response.data?.details : null;

  const field = (key, label, props = {}) => (
    <div className={props.wide ? 'sm:col-span-2' : ''}>
      <label className="label" htmlFor={`add-${key}`}>{label}{props.required && <span className="text-red-500"> *</span>}</label>
      <input id={`add-${key}`} className="input" value={form[key]} onChange={set(key)} required={props.required}
        ref={key === 'name' ? firstRef : undefined} {...(props.input || {})} />
      {props.hint}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="add-student-title">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={() => !save.isPending && onClose()} />
      <form onSubmit={submit} className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="bg-brand-gradient h-1.5 shrink-0" />
        <div className="flex items-start justify-between gap-4 px-6 pt-5">
          <div>
            <h2 id="add-student-title" className="text-base font-semibold text-ink">Add a student</h2>
            <p className="mt-0.5 text-sm text-slate-500">For many students at once, use Import students.</p>
          </div>
          <button type="button" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" onClick={onClose} aria-label="Close">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5">
          {added && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <span><span className="font-medium">{added.name}</span> was added{!added.course && ' without a course'}. Add the next one, or close.</span>
              <Link to={`/students/${added._id}`} className="font-medium underline" onClick={onClose}>View profile</Link>
            </div>
          )}
          {save.isError && (
            <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {errorMessage(save.error)}
              {duplicate?.existingId && (
                <> · <Link to={`/students/${duplicate.existingId}`} className="font-medium underline" onClick={onClose}>Open their profile</Link></>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {field('name', 'Full name', { required: true, input: { autoComplete: 'off' } })}
            {field('phone', 'Phone', { required: true, input: { inputMode: 'tel', placeholder: '10-digit mobile number', autoComplete: 'off' } })}
            {field('collegeName', 'College', {
              required: true,
              wide: true,
              input: { list: 'add-college-list', placeholder: 'Start typing to pick a college, or type a new one', autoComplete: 'off' },
              hint: form.collegeName.trim() && settled && collegeCheck && (
                <div className="mt-1 text-xs">
                  {collegeMatch ? (
                    <p className="text-emerald-700">Existing college: {collegeMatch.name}</p>
                  ) : collegeSimilar.length ? (
                    <p className="text-amber-700">
                      Did you mean{' '}
                      {collegeSimilar.map((c, i) => (
                        <span key={c._id}>
                          {i > 0 && ' or '}
                          <button type="button" className="font-semibold text-violet-700 underline" onClick={() => setForm((f) => ({ ...f, collegeName: c.name }))}>
                            {c.name}
                          </button>
                        </span>
                      ))}
                      ? Otherwise it will be added as a new college.
                    </p>
                  ) : (
                    <p className="text-amber-700">New college: it will be added to the college list.</p>
                  )}
                </div>
              ),
            })}
            <datalist id="add-college-list">
              {colleges?.map((c) => <option key={c._id} value={c.name} />)}
            </datalist>
            {field('course', 'Course', {
              input: { placeholder: 'e.g. B.Tech, BCA, B.Sc' },
              hint: !form.course.trim() && (
                <p className="mt-1 text-xs text-amber-700">Optional, but without it AI remarks can't suggest matching programs. You can add it later.</p>
              ),
            })}
            {field('department', 'Department / Branch', { input: { placeholder: 'e.g. Computer Science' } })}
            {field('year', 'Year of study', { input: { type: 'number', min: 1, max: 6, placeholder: 'e.g. 3' } })}
            {field('yearOfPassing', 'Year of passing', { input: { type: 'number', min: 2000, max: 2100, placeholder: 'e.g. 2027' } })}
            {field('interestedIn', 'Interested in', { input: { placeholder: 'e.g. MERN, Data Analytics' } })}
            {field('place', 'Place')}
            {field('email', 'Email (optional)', { wide: true, input: { type: 'email', autoComplete: 'off' } })}
          </div>
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4 sm:flex-row sm:justify-end">
          <button type="button" className="btn-secondary" disabled={save.isPending} onClick={onClose}>{added ? 'Done' : 'Cancel'}</button>
          <button className="btn-primary" disabled={save.isPending}>
            {save.isPending && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
            {save.isPending ? 'Saving…' : 'Add student'}
          </button>
        </div>
      </form>
    </div>
  );
}
