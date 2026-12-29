import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { useDownload } from '../components/DownloadDialog';
import PageHeader from '../components/PageHeader';
import { formatDateTime, ordinalYear } from '../utils/format';
import { WarningCard } from '../components/WarningCards';

const FIELD_LABELS = {
  name: 'Name', phone: 'Phone', email: 'Email', college: 'College', course: 'Course', department: 'Department',
  year: 'Year', yearOfPassing: 'Year of passing', interestedIn: 'Interested in', place: 'Place',
};

const post = (url, file) => {
  const fd = new FormData();
  fd.append('file', file);
  return api.post(url, fd).then((r) => r.data);
};

function Stat({ label, value, tone = 'text-ink' }) {
  return (
    <div className="rounded-lg bg-slate-50 p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

function IssueList({ title, items, render, tone }) {
  if (!items?.length) return null;
  return (
    <details className={`mt-4 rounded-lg border p-3 ${tone}`} open={items.length <= 10}>
      <summary className="cursor-pointer text-sm font-medium">{title} ({items.length})</summary>
      <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto text-sm">{items.map(render)}</ul>
    </details>
  );
}

export default function ImportStudents() {
  const download = useDownload();
  const qc = useQueryClient();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);

  const logs = useQuery({ queryKey: ['import-logs'], queryFn: () => api.get('/import/logs').then((r) => r.data.items) });
  const preview = useMutation({ mutationFn: (f) => post('/import/preview', f) });
  const commit = useMutation({
    mutationFn: (f) => post('/import/students', f),
    onSuccess: () => ['students', 'student-filters', 'dashboard', 'import-logs', 'colleges', 'warnings'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });

  const choose = (f) => {
    if (!f) return;
    setFile(f);
    commit.reset();
    preview.mutate(f);
  };
  const reset = () => {
    setFile(null);
    preview.reset();
    commit.reset();
    if (inputRef.current) inputRef.current.value = '';
  };

  const p = preview.data;
  const r = commit.data;

  return (
    <>
      <PageHeader
        title="Import students"
        subtitle="Upload an Excel (.xlsx) or CSV file. Students are matched by phone number: new ones are added, existing ones are updated. Internship status is never changed by an import."
        actions={<button className="btn-secondary" onClick={() => download({
              url: '/import/template',
              fileName: 'students-template.csv',
              title: 'Download the student file template?',
              details: ['Empty CSV with the correct column headings', 'Fill it in Excel or Google Sheets, then upload it here'],
            })}>Download template</button>}
      />

      {/* Step 1: choose file */}
      <div
        className="card mb-6 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 p-10 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}
      >
        <p className="mb-1 font-medium text-slate-800">{file ? file.name : 'Drag & drop an Excel (.xlsx) or CSV file here'}</p>
        <p className="mb-4 text-sm text-slate-500">
          Required columns: Name, Phone, College. Recommended: Course (needed for program suggestions in AI remarks). Optional: Email, Branch/Department, Year, Year of passing, Interested in, Place.
          <br />Old .xls files: open in Excel and use <i>Save As → Excel Workbook (.xlsx)</i>.
        </p>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={() => inputRef.current?.click()}>{file ? 'Choose another file' : 'Choose file'}</button>
          {file && <button className="btn-secondary" onClick={reset}>Clear</button>}
        </div>
        <input ref={inputRef} type="file" accept=".csv,.xlsx" hidden onChange={(e) => choose(e.target.files[0])} />
      </div>

      {preview.isPending && <div className="card mb-6 p-6 text-sm text-slate-500">Reading file…</div>}
      {preview.isError && <div className="card mb-6 border-red-200 bg-red-50 p-6 text-sm text-red-700">{errorMessage(preview.error)}</div>}

      {/* Step 2: preview */}
      {p && !r && (
        <div className="card mb-6 p-6">
          <h2 className="mb-4 font-semibold text-ink">Preview</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Rows in file" value={p.totalRows} />
            <Stat label="Valid rows" value={p.validRows} tone="text-emerald-700" />
            <Stat label="New students" value={p.newStudents} tone="text-violet-700" />
            <Stat label="Already in portal" value={p.existingStudents} />
            <Stat label="Rows with errors" value={p.errors.length} tone={p.errors.length ? 'text-red-600' : 'text-ink'} />
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-medium text-slate-700">Column mapping</h3>
              <ul className="space-y-1 text-sm">
                {Object.entries(FIELD_LABELS).map(([k, label]) => (
                  <li key={k} className="flex justify-between rounded bg-slate-50 px-3 py-1.5">
                    <span className="text-slate-600">{label}</span>
                    {p.mapping[k] ? <span className="text-ink">← “{p.mapping[k]}”</span> : <span className="text-slate-400">not in file</span>}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-medium text-slate-700">Colleges in this file</h3>
              <ul className="mb-4 space-y-1 text-sm">{p.colleges.map((c) => <li key={c} className="rounded bg-slate-50 px-3 py-1.5">{c}</li>)}</ul>
              <h3 className="mb-2 text-sm font-medium text-slate-700">Ignored columns</h3>
              <p className="text-sm text-slate-500">{p.ignored.join(', ') || 'None'}</p>
            </div>
          </div>

          {p.noCourse > 0 && (
            <WarningCard
              title={p.mapping.course ? `${p.noCourse} row(s) have no course` : 'This file has no Course column'}
              text={`${p.mapping.course ? 'These students' : `All ${p.validRows} students`} will be imported without a course. Existing students keep the course they already have. Add the course later so AI remarks can suggest matching programs.`}
            />
          )}

          <IssueList title="Rows that will be skipped" items={p.errors} tone="border-red-200 bg-red-50 text-red-800"
            render={(e) => <li key={e.row}>Row {e.row}{e.name && ` (${e.name})`}: {e.reason}</li>} />
          <IssueList title="Warnings (row still imported)" items={p.warnings} tone="border-amber-200 bg-amber-50 text-amber-800"
            render={(w, i) => <li key={i}>Row {w.row}: {w.message}</li>} />

          <h3 className="mb-2 mt-5 text-sm font-medium text-slate-700">First {p.sample.length} rows after cleaning</h3>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[900px]">
              <thead className="bg-slate-50">
                <tr>{['Row', 'Name', 'Phone', 'Email', 'Course', 'Department', 'Year', 'Passing', 'Interested in', 'Place', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {p.sample.map((s) => (
                  <tr key={s.row}>
                    <td className="td text-slate-400">{s.row}</td>
                    <td className="td font-medium">{s.name}</td>
                    <td className="td tabular-nums">{s.phone}</td>
                    <td className="td">{s.email || '—'}</td>
                    <td className="td">{s.course || <span className="rounded bg-amber-100 px-1 py-px text-[10px] font-semibold text-amber-800">No course</span>}</td>
                    <td className="td">{s.department || '—'}</td>
                    <td className="td whitespace-nowrap">{ordinalYear(s.year)}</td>
                    <td className="td">{s.yearOfPassing || '—'}</td>
                    <td className="td">{s.interestedIn || '—'}</td>
                    <td className="td">{s.place || '—'}</td>
                    <td className="td">{s.existing ? <span className="text-xs text-slate-500">update</span> : <span className="text-xs text-violet-700">new</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {commit.isError && <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(commit.error)}</div>}
          <div className="mt-6 flex gap-2">
            <button className="btn-primary" disabled={!p.validRows || commit.isPending} onClick={() => commit.mutate(file)}>
              {commit.isPending ? 'Importing…' : `Import ${p.validRows} student${p.validRows === 1 ? '' : 's'}`}
            </button>
            <button className="btn-secondary" onClick={reset}>Cancel</button>
          </div>
        </div>
      )}

      {/* Step 3: result */}
      {r && (
        <div className="card mb-6 border-emerald-200 p-6">
          <h2 className="mb-4 font-semibold text-emerald-800">Import complete: {r.fileName}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Added" value={r.inserted} tone="text-emerald-700" />
            <Stat label="Updated" value={r.updated} />
            <Stat label="Unchanged" value={r.unchanged} />
            <Stat label="Failed" value={r.failed} tone={r.failed ? 'text-red-600' : 'text-ink'} />
            <Stat label="New colleges" value={r.collegesCreated} />
          </div>
          {r.noCourse > 0 && (
            <div className="mt-4">
              <WarningCard
                title={`${r.noCourse} imported row(s) had no course`}
                text="Add their course so AI remarks can suggest matching Reveforge programs."
                actions={[{ label: 'Show students without a course', to: '/students?missing=course' }]}
              />
            </div>
          )}
          <IssueList title="Failed rows" items={r.errors} tone="border-red-200 bg-red-50 text-red-800"
            render={(e, i) => <li key={i}>Row {e.row}{e.name && ` (${e.name})`}: {e.reason}</li>} />
          <div className="mt-6 flex gap-2">
            <Link className="btn-primary" to="/students">View students</Link>
            <button className="btn-secondary" onClick={reset}>Import another file</button>
          </div>
        </div>
      )}

      {/* History */}
      <div className="card overflow-hidden">
        <h2 className="border-b border-slate-200 px-5 py-4 text-sm font-semibold text-slate-700">Import history</h2>
        <table className="w-full">
          <thead className="bg-slate-50">
            <tr>{['Date', 'File', 'By', 'Rows', 'Added', 'Updated', 'Unchanged', 'Failed'].map((h) => <th key={h} className="th">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.data?.map((l) => (
              <tr key={l._id}>
                <td className="td whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                <td className="td">{l.fileName}</td>
                <td className="td">{l.uploadedBy?.name || 'CLI'}</td>
                <td className="td tabular-nums">{l.totalRows}</td>
                <td className="td tabular-nums text-emerald-700">{l.inserted}</td>
                <td className="td tabular-nums">{l.updated}</td>
                <td className="td tabular-nums">{l.unchanged}</td>
                <td className="td tabular-nums">{l.failed}</td>
              </tr>
            ))}
            {!logs.data?.length && <tr><td className="td text-slate-400" colSpan={8}>No imports yet</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
