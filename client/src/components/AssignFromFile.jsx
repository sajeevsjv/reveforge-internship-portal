import { useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { useDownload } from './DownloadDialog';

const TONES = {
  assign: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  new: 'bg-violet-50 text-violet-700 ring-violet-200',
  missing_info: 'bg-amber-50 text-amber-700 ring-amber-200',
  on_this_day: 'bg-slate-100 text-slate-600 ring-slate-200',
  other_day: 'bg-blue-50 text-blue-700 ring-blue-200',
  completed: 'bg-slate-100 text-slate-600 ring-slate-200',
  invalid: 'bg-red-50 text-red-700 ring-red-200',
};
const SHORT = {
  assign: 'Will be assigned',
  new: 'New student',
  missing_info: 'Missing details',
  on_this_day: 'Already on this day',
  other_day: 'On another day',
  completed: 'Already completed',
  invalid: 'Invalid row',
};

const upload = (url, file, extra = {}) => {
  const fd = new FormData();
  fd.append('file', file);
  Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
  return api.post(url, fd).then((r) => r.data);
};

/** "Assign from Excel / CSV" tab on an internship day. */
export default function AssignFromFile({ day, onAssigned, setNotice }) {
  const download = useDownload();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [createMissing, setCreateMissing] = useState(true);
  const [show, setShow] = useState('all');

  const reset = () => {
    setFile(null);
    setPreview(null);
    setError('');
    setShow('all');
    if (inputRef.current) inputRef.current.value = '';
  };

  const choose = async (f) => {
    if (!f) return;
    setFile(f);
    setPreview(null);
    setError('');
    setBusy(true);
    try {
      setPreview(await upload(`/days/${day._id}/assign/preview`, f));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const assign = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await upload(`/days/${day._id}/assign`, file, { createMissing: String(addNew) });
      const left = Object.values(r.notAssigned).reduce((a, b) => a + b, 0);
      setNotice({
        tone: r.skipped.length ? 'warn' : 'success',
        text: `${r.added} student(s) assigned to ${day.title}${r.created ? ` (${r.created} new student(s) added to the portal)` : ''}.${
          left ? ` ${left} row(s) in the file were not assigned.` : ''
        }${r.skipped.length ? ` Skipped: ${r.skipped.map((s) => (s.name ? `${s.name} (${s.reason})` : s.reason)).join(', ')}` : ''}`,
      });
      reset();
      onAssigned();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const c = preview?.counts;
  const addNew = Boolean(createMissing && preview?.canCreate && c?.new);
  const toAssign = c ? c.assign + (addNew ? c.new : 0) : 0;
  const over = preview && toAssign > preview.seatsLeft;
  const rows = preview ? (show === 'all' ? preview.rows : preview.rows.filter((r) => r.category === show)) : [];

  return (
    <>
      <div
        className="card mb-4 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 p-8 text-center"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          choose(e.dataTransfer.files[0]);
        }}
      >
        <p className="mb-1 font-medium text-slate-800">{file ? file.name : `Upload the list of students selected for ${day.title}`}</p>
        <p className="mb-4 max-w-2xl text-sm text-slate-500">
          Excel (.xlsx) or CSV. Only a <b>Phone</b> column is required: students are matched by phone number.
          To add students who aren't in the portal yet, also include <b>Name and College</b>. Course is recommended (needed for program suggestions in AI remarks); Branch, Year, Place are optional.
        </p>
        <div className="flex gap-2">
          <button className="btn-primary" disabled={busy} onClick={() => inputRef.current?.click()}>
            {file ? 'Choose another file' : 'Choose file'}
          </button>
          {file && <button className="btn-secondary" onClick={reset}>Clear</button>}
          {!file && (
            <button className="btn-secondary" onClick={() => download({
              url: '/import/template',
              fileName: 'students-template.csv',
              title: 'Download the student file template?',
              details: ['Empty CSV with the correct column headings', 'Fill it in Excel or Google Sheets, then upload it here'],
            })}>Download template</button>
          )}
        </div>
        <input ref={inputRef} type="file" accept=".csv,.xlsx" hidden onChange={(e) => choose(e.target.files[0])} />
      </div>

      {busy && !preview && <div className="card mb-4 p-6 text-sm text-slate-500">Reading file…</div>}
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {preview && (
        <div className="card p-6">
          <div className="mb-4 flex flex-wrap gap-2">
            <button
              onClick={() => setShow('all')}
              className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${show === 'all' ? 'bg-slate-800 text-white ring-slate-800' : 'bg-white text-slate-600 ring-slate-300'}`}
            >
              All rows · {preview.totalRows}
            </button>
            {Object.keys(SHORT).filter((k) => c[k]).map((k) => (
              <button
                key={k}
                onClick={() => setShow(k)}
                className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${TONES[k]} ${show === k ? 'ring-2' : ''}`}
                title={preview.labels[k]}
              >
                {SHORT[k]} · {c[k]}
              </button>
            ))}
          </div>

          {c.new > 0 && (
            preview.canCreate ? (
              <label className="mb-4 flex items-start gap-2 rounded-lg bg-violet-50 p-3 text-sm text-violet-900">
                <input type="checkbox" className="mt-0.5" checked={createMissing} onChange={(e) => setCreateMissing(e.target.checked)} />
                <span>
                  Add the <b>{c.new}</b> student(s) who are not in the portal yet, and assign them too.
                  <span className="block text-xs text-violet-700">They're added to the master student list like a normal import.</span>
                </span>
              </label>
            ) : (
              <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                {c.new} student(s) are not in the portal. To add them, the file needs Name and College columns. Or import them first via “Import Students”.
              </p>
            )
          )}

          <div className="mb-3 max-h-[420px] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[820px]">
              <thead className="sticky top-0 bg-slate-50">
                <tr>{['Row', 'Name', 'Phone', 'College', 'Course', 'Result', 'Note'].map((h) => <th key={h} className="th">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={`${r.row}-${r.phone}`}>
                    <td className="td text-slate-400">{r.row}</td>
                    <td className="td font-medium">{r.name || '—'}</td>
                    <td className="td tabular-nums">{r.phone || '—'}</td>
                    <td className="td max-w-[200px] truncate" title={r.college}>{r.college || '—'}</td>
                    <td className="td">{r.course || '—'}</td>
                    <td className="td">
                      <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[r.category]}`}>
                        {r.category === 'new' && !addNew ? 'Not in portal' : SHORT[r.category]}
                      </span>
                    </td>
                    <td className="td text-xs text-slate-500">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview.warnings?.length > 0 && (
            <p className="mb-3 text-xs text-amber-700">{preview.warnings.length} warning(s), e.g. row {preview.warnings[0].row}: {preview.warnings[0].message}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="text-sm">
              <b>{toAssign}</b> student(s) will be assigned ·{' '}
              <span className={over ? 'font-medium text-red-600' : 'text-slate-600'}>{preview.seatsLeft} seat(s) left</span>
              {over && <span className="block text-xs text-red-600">Too many for the seats left. Increase seats (Edit) or remove rows from the file.</span>}
            </div>
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={reset}>Cancel</button>
              <button className="btn-primary" disabled={busy || !toAssign || over} onClick={assign}>
                {busy ? 'Assigning…' : `Assign ${toAssign} to ${day.title}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
