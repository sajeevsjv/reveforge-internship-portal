import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage, isUncertainError } from '../api/client';
import Spinner from './Spinner';
import ConfirmDialog from './ConfirmDialog';
import { ROUNDS, ROUND_LABELS, ROUND_SHORT, computeScores, maxTotal } from '../utils/scoring';
import { formatDayLong, todayInput, toInputDate } from '../utils/format';
import CourseLine from './CourseLine';

const toNum = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const FIELDS = [...ROUNDS, 'overallRemarks'];

/**
 * One sheet for the whole day: attendance + 3 marks per row.
 * - Typing a mark marks the student present automatically.
 * - Fully marked rows show as a locked line with an Edit button.
 * - One Save button sends every changed row.
 */
export default function MarksSheet({ day, onSaved, setNotice }) {
  const location = useLocation();
  const backTo = { from: { path: location.pathname + location.search, label: `Back to ${day.title}` } };
  const started = toInputDate(day.date) <= todayInput();
  const editable = day.canEvaluate && day.status !== 'completed' && started;

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['participants', day._id],
    queryFn: () => api.get(`/days/${day._id}/participants`).then((r) => r.data.items),
  });
  const [drafts, setDrafts] = useState({}); // id -> { attendance?, aptitude?, gd?, hr?, overallRemarks? } as strings
  const [editing, setEditing] = useState(new Set()); // fully marked rows reopened for editing
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [openRemarks, setOpenRemarks] = useState(new Set()); // rows with the remarks panel open
  const [remarksEdit, setRemarksEdit] = useState({}); // id -> text before editing (panel in edit mode)
  const [aiWritten, setAiWritten] = useState(new Set()); // remarks the AI wrote in this session
  const [deleteRemarks, setDeleteRemarks] = useState(null); // student whose remarks to delete

  const students = data || [];
  const dirtyIds = Object.keys(drafts);

  useEffect(() => {
    if (!dirtyIds.length) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirtyIds.length]);

  // ---- values: draft if changed, else what is saved
  const savedVal = (s, f) => {
    if (f === 'attendance') return s.internship.attendance;
    if (f === 'overallRemarks') return s.internship.overallRemarks || '';
    return s.internship[f]?.marks != null ? String(s.internship[f].marks) : '';
  };
  const val = (s, f) => drafts[s._id]?.[f] ?? savedVal(s, f);
  const isDone = (s) => s.internship.attendance === 'present' && ROUNDS.every((r) => savedVal(s, r) !== '');
  const isLockedRow = (s) => isDone(s) && !drafts[s._id] && !editing.has(s._id);

  const setFields = (s, fields) => {
    const row = { ...drafts[s._id], ...fields };
    for (const [k, v] of Object.entries(row)) if (savedVal(s, k) === v) delete row[k];
    const next = { ...drafts };
    if (Object.keys(row).length) next[s._id] = row;
    else delete next[s._id];
    setDrafts(next);
    setServerErrors({});
  };

  const changeMark = (s, f, v) => {
    const fields = { [f]: v };
    // Entering a mark means the student is here.
    if (ROUNDS.includes(f) && v !== '' && val(s, 'attendance') !== 'present') fields.attendance = 'present';
    setFields(s, fields);
  };

  const changeAttendance = (s, a) => {
    const next = val(s, 'attendance') === a ? 'pending' : a; // click again to undo
    const fields = { attendance: next };
    // Absent / not marked students can't keep marks: clear them (undo with Discard).
    if (next !== 'present') for (const f of FIELDS) fields[f] = '';
    setFields(s, fields);
  };

  const cellError = (s, r) => {
    const v = val(s, r);
    if (v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > day.maxMarks[r]) return `0–${day.maxMarks[r]}`;
    if (Math.round(n * 100) !== n * 100) return 'max 2 decimals';
    return serverErrors[`${s._id}:${r}`] || null;
  };
  const hasErrors = dirtyIds.some((id) => {
    const s = students.find((x) => x._id === id);
    return s && ROUNDS.some((r) => cellError(s, r));
  });

  // ---- counts, filter, search
  const counts = useMemo(() => {
    const c = { all: students.length, todo: 0, done: 0, absent: 0 };
    students.forEach((s) => {
      if (s.internship.attendance === 'absent') c.absent += 1;
      else if (isDone(s)) c.done += 1;
      else c.todo += 1;
    });
    return c;
  }, [students]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = search.trim().toLowerCase();
  const rows = students.filter((s) => {
    if (q && !s.name.toLowerCase().includes(q) && !s.phone.includes(q)) return false;
    if (filter === 'todo') return s.internship.attendance !== 'absent' && !isDone(s);
    if (filter === 'done') return isDone(s);
    if (filter === 'absent') return s.internship.attendance === 'absent';
    return true;
  });
  const toMark = counts.all - counts.absent;

  // Enter / ↑ / ↓ move between cells in a column, like a spreadsheet.
  const onKey = (e, rowIdx, col) => {
    const step = { Enter: e.shiftKey ? -1 : 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    for (let i = rowIdx + step; i >= 0 && i < rows.length; i += step) {
      const el = document.getElementById(`m-${i}-${col}`);
      if (el) return el.focus();
    }
  };

  // ---- save: attendance "present" first, then marks, then absent / pending.
  // `only` saves just those students (the remarks box), keeping other rows' unsaved changes.
  const save = async (only) => {
    const ids = only || dirtyIds;
    if (!ids.length) return;
    setBusy(true);
    try {
      const present = [];
      const notPresent = [];
      const entries = [];
      for (const studentId of ids) {
        const d = drafts[studentId];
        if (!d) continue;
        if (d.attendance === 'present') present.push({ studentId, attendance: 'present' });
        else if (d.attendance) notPresent.push({ studentId, attendance: d.attendance });
        // Drafts only keep fields that differ from what is saved, so a row going absent
        // carries mark fields only if it had saved marks to clear (while still present).
        const marks = Object.keys(d).filter((k) => FIELDS.includes(k));
        if (marks.length) {
          const e = { studentId };
          marks.forEach((k) => { e[k] = k === 'overallRemarks' ? d[k] : toNum(d[k]); });
          entries.push(e);
        }
      }
      if (present.length) await api.patch(`/days/${day._id}/attendance`, { updates: present });
      if (entries.length) await api.put(`/days/${day._id}/marks`, { entries });
      if (notPresent.length) await api.patch(`/days/${day._id}/attendance`, { updates: notPresent });

      const n = ids.length;
      const keep = (set) => new Set([...set].filter((id) => !ids.includes(id)));
      setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.includes(id))));
      setEditing(keep);
      setOpenRemarks(keep);
      setRemarksEdit((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !ids.includes(id))));
      await refetch();
      onSaved();
      const one = only && students.find((x) => x._id === only[0]);
      setNotice({ tone: 'success', text: one ? `Saved ${one.name}.` : `Saved ${n} student${n > 1 ? 's' : ''}.` });
    } catch (err) {
      const problems = err?.response?.data?.details?.problems || [];
      setServerErrors(Object.fromEntries(problems.filter((p) => p.field).map((p) => [`${p.studentId}:${p.field}`, p.message])));
      setNotice({ tone: 'error', text: errorMessage(err) });
      refetch();
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    setDrafts({});
    setEditing(new Set());
    setOpenRemarks(new Set());
    setRemarksEdit({});
    setServerErrors({});
  };

  // ---- AI remarks: suggestions from the marks (draft or saved), filled in as unsaved remarks.
  const [aiBusy, setAiBusy] = useState(null); // student id, or 'all'
  const [aiConfirm, setAiConfirm] = useState(false);
  const marksOf = (s) => Object.fromEntries(ROUNDS.map((r) => [r, cellError(s, r) ? null : toNum(val(s, r))]));
  const hasAnyMark = (s) => ROUNDS.some((r) => marksOf(s)[r] != null);
  const aiCandidates = students.filter((s) => val(s, 'attendance') === 'present' && hasAnyMark(s) && !val(s, 'overallRemarks').trim());

  const applyRemarks = (remarks) => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const [id, text] of Object.entries(remarks)) {
        const s = students.find((x) => x._id === id);
        if (!s) continue;
        const row = { ...next[id], overallRemarks: text };
        if (savedVal(s, 'overallRemarks') === text) delete row.overallRemarks;
        if (Object.keys(row).length) next[id] = row;
        else delete next[id];
      }
      return next;
    });
    setEditing((prev) => {
      const next = new Set(prev);
      Object.keys(remarks).forEach((id) => next.add(id)); // fully marked rows open so the new text shows as unsaved
      return next;
    });
    setAiWritten((prev) => new Set([...prev, ...Object.keys(remarks)]));
  };

  const [aiProgress, setAiProgress] = useState(null); // { done, total } while writing for many
  const suggest = async (list, key) => {
    setAiBusy(key);
    const data = { remarks: {}, missing: 0 };
    try {
      const items = list.map((s) => ({ studentId: s._id, ...marksOf(s) }));
      // A few students per request, so each one answers quickly; remarks appear as they arrive.
      for (let i = 0; i < items.length; i += 15) {
        if (items.length > 15) setAiProgress({ done: i, total: items.length });
        // The AI can be slow: wait longer than for other requests (nothing is saved by this call).
        const { data: part } = await api.post(`/days/${day._id}/ai-remarks`, { items: items.slice(i, i + 15) }, { timeout: 150_000 });
        applyRemarks(part.remarks);
        Object.assign(data.remarks, part.remarks);
        data.missing += part.missing || 0;
      }
      const n = Object.keys(data.remarks).length;
      if (key === 'all') {
        setNotice({
          tone: n ? 'success' : 'warn',
          text: n
            ? `AI wrote remarks for ${n} student${n > 1 ? 's' : ''}${data.missing ? ` (${data.missing} could not be written, try again)` : ''}. Review them, edit if needed, then click Save.`
            : 'The AI did not return any remarks. Try again.',
        });
      } else if (!n) {
        setNotice({ tone: 'warn', text: 'The AI did not return a remark. Try again.' });
      }
    } catch (err) {
      const got = Object.keys(data.remarks).length;
      const msg = isUncertainError(err) ? 'The AI took too long to answer. Google’s AI may be busy: try again in a few minutes.' : errorMessage(err);
      setNotice({ tone: 'error', text: got ? `${msg} Remarks were written for ${got} student${got > 1 ? 's' : ''} before that: review and save them.` : msg });
    } finally {
      setAiBusy(null);
      setAiProgress(null);
    }
  };

  // ---- remarks panel: View (read, then Edit / Delete) or Edit (textarea)
  const without = (obj, id) => Object.fromEntries(Object.entries(obj).filter(([k]) => k !== id));
  const closeRemarks = (s) => {
    setOpenRemarks((prev) => { const n = new Set(prev); n.delete(s._id); return n; });
    setRemarksEdit((prev) => without(prev, s._id));
  };
  const startEdit = (s) => {
    setOpenRemarks((prev) => new Set(prev).add(s._id));
    setRemarksEdit((prev) => ({ ...prev, [s._id]: val(s, 'overallRemarks') }));
    if (isLockedRow(s)) setEditing(new Set(editing).add(s._id)); // a fully marked row opens for editing
    setTimeout(() => document.getElementById(`remarks-${s._id}`)?.focus(), 0);
  };
  const openView = (s) => {
    setOpenRemarks((prev) => new Set(prev).add(s._id));
    setRemarksEdit((prev) => without(prev, s._id));
  };
  /** Cancel: put back the text from before Edit, then back to View (or closed if there is none). */
  const cancelEdit = (s) => {
    const before = remarksEdit[s._id] ?? '';
    changeMark(s, 'overallRemarks', before);
    if (before.trim()) openView(s);
    else closeRemarks(s);
  };
  const remarksUnsaved = (s) => drafts[s._id]?.overallRemarks !== undefined;

  /** Delete: saved remarks are removed right away; an unsaved (e.g. AI) text is just dropped. */
  const confirmDeleteRemarks = async () => {
    const s = deleteRemarks;
    const wasSaved = Boolean(savedVal(s, 'overallRemarks'));
    setBusy(true);
    try {
      if (wasSaved) await api.put(`/days/${day._id}/marks`, { entries: [{ studentId: s._id, overallRemarks: '' }] });
      setDrafts((prev) => {
        const row = { ...prev[s._id] };
        delete row.overallRemarks;
        const next = { ...prev };
        if (Object.keys(row).length) next[s._id] = row;
        else delete next[s._id];
        return next;
      });
      setAiWritten((prev) => { const n = new Set(prev); n.delete(s._id); return n; });
      closeRemarks(s);
      if (wasSaved) {
        await refetch();
        onSaved();
      }
      setNotice({ tone: 'success', text: `Remarks deleted for ${s.name}.` });
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
      setDeleteRemarks(null);
    }
  };

  if (isLoading) return <Spinner />;

  const progress = toMark ? Math.round((counts.done / toMark) * 100) : 0;

  return (
    <>
      {/* sticky toolbar: progress, search, filters, save */}
      <div className="sticky top-0 z-10 mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-[220px] flex-1">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600"><b className="text-ink">{counts.done}</b> of {toMark} students fully marked</span>
              <span className="tabular-nums text-slate-500">{progress}%</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
          {editable && (
            <div className="flex items-center gap-3">
              {day.aiRemarks && (
                <button
                  className="btn-secondary"
                  disabled={!aiCandidates.length || Boolean(aiBusy) || busy}
                  title={aiCandidates.length ? '' : 'Every present student with marks already has remarks'}
                  onClick={() => setAiConfirm(true)}
                >
                  <SparkIcon />
                  {aiBusy === 'all' ? (aiProgress ? `Writing… ${aiProgress.done}/${aiProgress.total}` : 'Writing remarks…') : `AI remarks${aiCandidates.length ? ` (${aiCandidates.length})` : ''}`}
                </button>
              )}
              {dirtyIds.length > 0 && <button className="text-sm text-slate-500 hover:underline" onClick={discard}>Discard</button>}
              <button className="btn-primary" disabled={!dirtyIds.length || hasErrors || busy} onClick={() => save()}>
                {busy ? 'Saving…' : dirtyIds.length ? `Save ${dirtyIds.length} change${dirtyIds.length > 1 ? 's' : ''}` : 'All saved ✓'}
              </button>
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input className="input w-60 py-1.5" placeholder="Search name or phone…" value={search} onChange={(e) => setSearch(e.target.value)} />
          {[
            ['all', 'All'],
            ['todo', 'To mark'],
            ['done', 'Marked'],
            ['absent', 'Absent'],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${filter === key ? 'bg-violet-700 text-white ring-violet-700' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50'}`}
            >
              {label} <span className="opacity-70">{counts[key]}</span>
            </button>
          ))}
        </div>
      </div>

      {!editable && (
        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
          {day.status === 'completed'
            ? 'This internship is completed, so marks are locked. An admin can reopen it to make changes.'
            : !day.canEvaluate
              ? 'View only: you are not an evaluator for this internship day.'
              : `Marks can be entered from ${formatDayLong(day.date)}.`}
        </div>
      )}

      <CommonRemarks day={day} editable={editable} onSaved={onSaved} setNotice={setNotice} />

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="th w-10">#</th>
                <th className="th">Student</th>
                <th className="th w-36">Attendance</th>
                {ROUNDS.map((r) => (
                  <th key={r} className="th w-28 text-center" title={ROUND_LABELS[r]}>
                    {ROUND_SHORT[r]} <span className="font-normal normal-case text-slate-400">/ {day.maxMarks[r]}</span>
                  </th>
                ))}
                <th className="th text-right">Total <span className="font-normal normal-case text-slate-400">/ {maxTotal(day)}</span></th>
                <th className="th text-right">%</th>
                <th className="th min-w-[180px]">Remarks</th>
                {editable && <th className="th w-20" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s, idx) => {
                const att = val(s, 'attendance');
                const locked = !editable || isLockedRow(s);
                const showInputs = !locked && att !== 'absent';
                const marks = Object.fromEntries(ROUNDS.map((r) => [r, cellError(s, r) ? null : toNum(val(s, r))]));
                const sc = computeScores(marks, day);
                const dirty = Boolean(drafts[s._id]);
                const remarks = val(s, 'overallRemarks');
                const canEditRemarks = editable && att === 'present';
                const remarksOpen = openRemarks.has(s._id) && (canEditRemarks || Boolean(remarks));
                const remarksEditing = remarksOpen && canEditRemarks && s._id in remarksEdit;
                const unsavedRemarks = remarksUnsaved(s);
                const rowTone = dirty ? 'bg-amber-50/70' : att === 'absent' ? 'bg-slate-50/60 text-slate-400' : '';
                return (
                  <Fragment key={s._id}>
                  <tr className={`${rowTone} ${remarksOpen ? '[&>td]:border-b-0' : ''}`}>
                    <td className="td text-slate-400">{idx + 1}</td>
                    <td className="td">
                      <Link to={`/students/${s._id}`} state={backTo} className="font-medium text-ink hover:text-violet-700">{s.name}</Link>
                      <div className="max-w-[240px] truncate text-xs text-slate-500" title={s.college?.name}>
                        <CourseLine s={{ course: s.course, department: s.college?.name }} />
                      </div>
                    </td>
                    <td className="td">
                      {editable && !isLockedRow(s) ? (
                        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300">
                          {[
                            ['present', 'P', 'Present', 'bg-emerald-600 text-white'],
                            ['absent', 'A', 'Absent', 'bg-amber-500 text-white'],
                          ].map(([key, short, label, active]) => (
                            <button
                              key={key}
                              title={att === key ? `${label} (click again to undo)` : `Mark ${label.toLowerCase()}`}
                              onClick={() => changeAttendance(s, key)}
                              className={`px-3 py-1 text-xs font-semibold ${att === key ? active : 'bg-white text-slate-500 hover:bg-slate-50'}`}
                            >
                              {short}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className={`text-xs font-medium capitalize ${att === 'present' ? 'text-emerald-700' : att === 'absent' ? 'text-amber-700' : 'text-slate-400'}`}>
                          {att === 'pending' ? 'Not marked' : att}
                        </span>
                      )}
                    </td>
                    {ROUNDS.map((r, col) => {
                      const err = cellError(s, r);
                      return (
                        <td key={r} className="td text-center">
                          {showInputs ? (
                            <>
                              <input
                                id={`m-${idx}-${col}`}
                                inputMode="decimal"
                                placeholder="–"
                                className={`input w-20 text-center tabular-nums ${err ? 'border-red-400 bg-red-50 focus:border-red-500 focus:ring-red-100' : ''}`}
                                value={val(s, r)}
                                title={err || ''}
                                onChange={(e) => changeMark(s, r, e.target.value.trim())}
                                onKeyDown={(e) => onKey(e, idx, col)}
                                onFocus={(e) => e.target.select()}
                              />
                              {err && <div className="mt-0.5 text-[11px] text-red-600">{err}</div>}
                            </>
                          ) : (
                            <span className="tabular-nums">{val(s, r) === '' ? '—' : val(s, r)}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="td text-right font-semibold tabular-nums">{sc.total ?? '—'}</td>
                    <td className="td text-right tabular-nums text-violet-700">{sc.percentage != null ? `${sc.percentage}%` : '—'}</td>
                    <td className="td">
                      {remarks ? (
                        <div className="max-w-[260px]">
                          {!remarksOpen && <div className="line-clamp-2 text-sm text-slate-600">{remarks}</div>}
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <button
                              className={`text-xs font-medium hover:underline ${remarksOpen ? 'text-slate-500' : 'text-violet-700'}`}
                              aria-expanded={remarksOpen}
                              onClick={() => (remarksOpen ? closeRemarks(s) : openView(s))}
                            >
                              {remarksOpen ? 'Hide remarks' : 'View remarks'}
                            </button>
                            <RemarkTags ai={aiWritten.has(s._id) && unsavedRemarks} unsaved={unsavedRemarks} />
                          </div>
                        </div>
                      ) : canEditRemarks ? (
                        <button
                          className={`text-xs font-medium hover:underline ${remarksOpen ? 'text-slate-500' : 'text-violet-700'}`}
                          onClick={() => (remarksOpen ? cancelEdit(s) : startEdit(s))}
                        >
                          {remarksOpen ? 'Cancel' : '+ Add remarks'}
                        </button>
                      ) : (
                        <span className="text-sm text-slate-400">—</span>
                      )}
                    </td>
                    {editable && (
                      <td className="td text-right">
                        {isLockedRow(s) ? (
                          <button className="text-sm font-medium text-violet-700 hover:underline" onClick={() => setEditing(new Set(editing).add(s._id))}>
                            ✎ Edit
                          </button>
                        ) : dirty || editing.has(s._id) ? (
                          <button
                            className="text-xs text-slate-500 hover:underline"
                            onClick={() => {
                              const nd = { ...drafts };
                              delete nd[s._id];
                              const ne = new Set(editing);
                              ne.delete(s._id);
                              setDrafts(nd);
                              setEditing(ne);
                            }}
                          >
                            Undo
                          </button>
                        ) : isDone(s) ? (
                          <span className="text-xs text-emerald-600">✓</span>
                        ) : null}
                      </td>
                    )}
                  </tr>
                  {remarksOpen && (
                    <tr className={rowTone}>
                      <td />
                      <td colSpan={editable ? 9 : 8} className="px-4 pb-4 pt-0">
                        {remarksEditing ? (
                          <div className="rounded-lg border border-violet-200 bg-white p-3">
                            <div className="mb-1.5 flex flex-wrap items-center gap-2">
                              <label htmlFor={`remarks-${s._id}`} className="text-xs font-medium text-slate-600">
                                {remarksEdit[s._id] ? 'Edit remarks' : 'Add remarks'} for {s.name}
                              </label>
                              <RemarkTags ai={aiWritten.has(s._id) && unsavedRemarks} unsaved={unsavedRemarks} />
                            </div>
                            <textarea
                              id={`remarks-${s._id}`}
                              rows={7}
                              maxLength={1500}
                              className="input w-full resize-y leading-relaxed"
                              placeholder="How did this student do? Strengths, areas to improve…"
                              value={remarks}
                              onChange={(e) => changeMark(s, 'overallRemarks', e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Escape') cancelEdit(s); }}
                            />
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-slate-400">
                                {remarks.length}/1500{dirty && ' · Saving also saves this student’s marks and attendance changes'}
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {day.aiRemarks && (
                                  <button
                                    className="btn-secondary py-1.5"
                                    disabled={!hasAnyMark(s) || Boolean(aiBusy) || busy}
                                    title={hasAnyMark(s) ? 'Write remarks from this student’s marks' : 'Enter marks first'}
                                    onClick={() => suggest([s], s._id)}
                                  >
                                    <SparkIcon />
                                    {aiBusy === s._id ? 'Writing…' : remarks ? 'Rewrite with AI' : 'Write with AI'}
                                  </button>
                                )}
                                <button className="btn-secondary py-1.5" disabled={busy} onClick={() => cancelEdit(s)}>Cancel</button>
                                <button
                                  className="btn-primary py-1.5"
                                  disabled={!dirty || busy || ROUNDS.some((r) => cellError(s, r))}
                                  onClick={() => save([s._id])}
                                >
                                  {busy ? 'Saving…' : 'Save remarks'}
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className={`rounded-lg border p-3 ${unsavedRemarks ? 'border-amber-200 bg-amber-50/60' : 'border-slate-200 bg-white'}`}>
                            <div className="mb-1.5 flex flex-wrap items-center gap-2">
                              <span className="text-xs font-medium text-slate-600">Remarks for {s.name}</span>
                              <RemarkTags ai={aiWritten.has(s._id) && unsavedRemarks} unsaved={unsavedRemarks} />
                            </div>
                            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{remarks}</p>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-slate-500">
                                {unsavedRemarks ? 'Not saved yet: review it, then save.' : `${remarks.length} characters · saved`}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                {canEditRemarks && (
                                  <>
                                    <button className="btn-danger-soft py-1.5" disabled={busy} onClick={() => setDeleteRemarks(s)}>Delete</button>
                                    <button className="btn-secondary py-1.5" disabled={busy} onClick={() => startEdit(s)}>Edit</button>
                                  </>
                                )}
                                <button className="btn-secondary py-1.5" disabled={busy} onClick={() => closeRemarks(s)}>Close</button>
                                {canEditRemarks && unsavedRemarks && (
                                  <button
                                    className="btn-primary py-1.5"
                                    disabled={busy || ROUNDS.some((r) => cellError(s, r))}
                                    onClick={() => save([s._id])}
                                  >
                                    {busy ? 'Saving…' : 'Save remarks'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={10} className="td py-10 text-center text-slate-400">
                    {!students.length
                      ? 'No students assigned to this day yet.'
                      : filter === 'todo' && !q
                        ? 'Everyone is marked 🎉'
                        : 'No students match.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {editable && rows.length > 0 && (
          <div className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
            Just type the marks: the student is marked present automatically. Press Enter to jump to the next student. Use P / A for attendance, then click Save.
          </div>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(deleteRemarks)}
        danger
        title={deleteRemarks ? `Delete remarks for ${deleteRemarks.name}?` : ''}
        confirmLabel="Delete remarks"
        busy={busy}
        onConfirm={confirmDeleteRemarks}
        onCancel={() => setDeleteRemarks(null)}
      >
        {deleteRemarks && savedVal(deleteRemarks, 'overallRemarks')
          ? 'Their saved remarks are removed right away and no longer show on the scorecard. Their marks stay as they are.'
          : 'This remark is not saved yet, so it is just discarded.'}
      </ConfirmDialog>

      <ConfirmDialog
        open={aiConfirm}
        title={`Write remarks with AI for ${aiCandidates.length} student${aiCandidates.length === 1 ? '' : 's'}?`}
        confirmLabel="Write remarks"
        onConfirm={() => { setAiConfirm(false); suggest(aiCandidates, 'all'); }}
        onCancel={() => setAiConfirm(false)}
      >
        <p>For present students who have marks and no remarks yet. The AI writes two short paragraphs for each: how they did in the three rounds with tips to improve, then career guidance (a matching Reveforge program if their “Interested in” is filled, otherwise the Career Toolkit and free counselling).</p>
        <p className="mt-2">Only marks, course and “Interested in” are sent to the AI, never names, phone numbers or colleges. Nothing is saved until you review the remarks and click <b>Save</b>.</p>
      </ConfirmDialog>
    </>
  );
}

function RemarkTags({ ai, unsaved }) {
  return (
    <>
      {ai && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-medium text-violet-800">AI written</span>}
      {unsaved && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">Unsaved</span>}
    </>
  );
}

function SparkIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  );
}

/** Remarks for everyone on the day, kept apart from each student's own remarks. */
function CommonRemarks({ day, editable, onSaved, setNotice }) {
  const saved = day.commonRemarks || '';
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!open) setText(saved); }, [saved, open]);

  if (!editable && !saved) return null;

  const save = async () => {
    setBusy(true);
    try {
      await api.put(`/days/${day._id}/common-remarks`, { commonRemarks: text });
      setOpen(false);
      onSaved();
      setNotice({ tone: 'success', text: text.trim() ? 'Common remarks saved for everyone on this day.' : 'Common remarks removed.' });
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card mb-4 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-ink">Common remarks <span className="font-normal text-slate-500">· for every student on this day</span></div>
          {!open && (
            <p className={`mt-1 whitespace-pre-line text-sm ${saved ? 'text-slate-700' : 'text-slate-400'}`}>
              {saved || 'None yet. Add a note that applies to the whole batch; each student can still have their own remarks.'}
            </p>
          )}
        </div>
        {editable && !open && (
          <button className="btn-secondary py-1.5" onClick={() => setOpen(true)}>
            {saved ? '✎ Edit common remarks' : '+ Add common remarks'}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2">
          <textarea
            autoFocus
            rows={4}
            maxLength={1000}
            className="input w-full resize-y leading-relaxed"
            placeholder="e.g. The batch did well in the aptitude round; group discussion needs more participation."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">{text.length}/1000 · Shown on every student's scorecard and on the result sheet, next to their own remarks.</span>
            <div className="flex gap-2">
              <button className="btn-secondary py-1.5" disabled={busy} onClick={() => { setOpen(false); setText(saved); }}>Cancel</button>
              <button className="btn-primary py-1.5" disabled={busy || text.trim() === saved.trim()} onClick={save}>
                {busy ? 'Saving…' : 'Save common remarks'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
