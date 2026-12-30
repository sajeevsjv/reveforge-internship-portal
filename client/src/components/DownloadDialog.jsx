import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { downloadFile, errorMessage } from '../api/client';

const DownloadContext = createContext(null);

const FORMATS = {
  pdf: { label: 'PDF document', tone: 'bg-red-50 text-red-600 ring-red-100' },
  xlsx: { label: 'Excel workbook', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
  csv: { label: 'CSV file', tone: 'bg-sky-50 text-sky-700 ring-sky-100' },
};

/** Lower-case file-name friendly text, like the server's file names. */
export const slug = (s) => String(s || 'file').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'file';

/**
 * Asks for confirmation before every download.
 * Usage: const download = useDownload();
 *        download({ url, fileName, title, details: ['…'], note })  // note: text or a list of warnings
 * Optional `fields: [{ key, label, group }]` shows a tick box per field, all ticked; the chosen keys
 * are sent as ?fields=a,b,c (left out when every field is ticked).
 */
export function DownloadProvider({ children }) {
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const confirmRef = useRef(null);

  const download = useCallback((req) => {
    setError('');
    setBusy(false);
    setPicked(new Set((req.fields || []).map((f) => f.key)));
    setFieldsOpen(false);
    setRequest(req);
  }, []);

  const fields = request?.fields;
  const groups = useMemo(() => {
    const map = new Map();
    for (const f of fields || []) {
      const g = f.group || 'Fields';
      if (!map.has(g)) map.set(g, []);
      map.get(g).push(f);
    }
    return [...map];
  }, [fields]);
  const toggle = (keys, on) => setPicked((prev) => {
    const next = new Set(prev);
    keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
    return next;
  });
  const noneChosen = Boolean(fields?.length) && picked.size === 0;
  const leftOut = (fields || []).filter((f) => !picked.has(f.key)).map((f) => f.label);
  const fieldsSummary = !fields?.length ? '' : leftOut.length === 0 ? `All ${fields.length} fields` : noneChosen ? 'No fields ticked' : `${picked.size} of ${fields.length} fields`;

  const close = useCallback(() => {
    if (!busy) setRequest(null);
  }, [busy]);

  useEffect(() => {
    if (!request) return undefined;
    confirmRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    // The page behind stays still while the dialog is open.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [request, close]);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      let url = request.url;
      if (fields?.length && picked.size < fields.length) {
        const keys = fields.filter((f) => picked.has(f.key)).map((f) => f.key).join(',');
        url += `${url.includes('?') ? '&' : '?'}fields=${encodeURIComponent(keys)}`;
      }
      await downloadFile(url, request.fileName);
      setRequest(null);
    } catch (err) {
      // Blob responses hide the JSON error message; read it back out.
      let msg = errorMessage(err);
      const data = err?.response?.data;
      if (data instanceof Blob) {
        try { msg = JSON.parse(await data.text()).message || msg; } catch { /* keep generic message */ }
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const ext = request?.fileName?.split('.').pop()?.toLowerCase();
  const format = FORMATS[ext] || { label: 'File', tone: 'bg-slate-100 text-slate-600 ring-slate-200' };

  return (
    <DownloadContext.Provider value={download}>
      {children}
      {request && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="dl-title">
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={close} />
          <div className={`relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${fields?.length ? 'max-w-lg' : 'max-w-md'}`}>
            <div className="bg-brand-gradient h-1.5 shrink-0" />
            <div className="overflow-y-auto overscroll-contain p-6">
              <div className="flex items-start gap-4">
                <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xs font-bold uppercase ring-1 ring-inset ${format.tone}`}>
                  {ext || 'file'}
                </div>
                <div className="min-w-0">
                  <h2 id="dl-title" className="text-base font-semibold">{request.title || 'Download file?'}</h2>
                  <p className="mt-0.5 text-sm text-slate-500"><span className="break-all">{request.fileName}</span> · <span className="whitespace-nowrap">{format.label}</span></p>
                </div>
              </div>

              {request.details?.length > 0 && (
                <ul className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  {request.details.filter(Boolean).map((d) => (
                    <li key={d} className="flex gap-2"><span className="text-violet-500">•</span><span>{d}</span></li>
                  ))}
                </ul>
              )}
              {fields?.length > 0 && (
                <div className="mt-4 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    aria-expanded={fieldsOpen}
                    aria-controls="dl-fields"
                    onClick={() => setFieldsOpen((o) => !o)}
                    className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 ${fieldsOpen ? 'rounded-b-none border-b border-slate-100' : ''}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink">Fields to include</span>
                      <span className={`block truncate text-xs ${noneChosen ? 'text-red-600' : 'text-slate-500'}`}>
                        {fieldsSummary}
                        {leftOut.length > 0 && !noneChosen && <> · leaving out {leftOut.join(', ')}</>}
                      </span>
                    </span>
                    <svg className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${fieldsOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                  </button>

                  {/* No scroll box of its own: the dialog body is the one place that scrolls, so every field can be reached. */}
                  {fieldsOpen && (
                    <div id="dl-fields" role="group" aria-label="Fields to include">
                      <div className="flex items-center justify-end gap-3 px-4 pt-2.5 text-xs">
                        <button type="button" className="font-medium text-violet-700 hover:underline disabled:text-slate-400 disabled:no-underline" disabled={picked.size === fields.length} onClick={() => toggle(fields.map((f) => f.key), true)}>Tick all</button>
                        <button type="button" className="font-medium text-violet-700 hover:underline disabled:text-slate-400 disabled:no-underline" disabled={picked.size === 0} onClick={() => toggle(fields.map((f) => f.key), false)}>Untick all</button>
                      </div>
                      <div className="space-y-3 px-4 pb-3 pt-1">
                        {groups.map(([group, list]) => {
                          const on = list.filter((f) => picked.has(f.key)).length;
                          return (
                            <div key={group}>
                              <label className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                <input
                                  type="checkbox"
                                  className="h-3.5 w-3.5 accent-violet-600"
                                  checked={on === list.length}
                                  ref={(el) => { if (el) el.indeterminate = on > 0 && on < list.length; }}
                                  onChange={(e) => toggle(list.map((f) => f.key), e.target.checked)}
                                />
                                {group}
                              </label>
                              <div className="grid grid-cols-1 gap-x-4 gap-y-1 pl-5 sm:grid-cols-2">
                                {list.map((f) => (
                                  <label key={f.key} className="flex items-center gap-2 rounded py-0.5 text-sm text-slate-700">
                                    <input type="checkbox" className="h-4 w-4 accent-violet-600" checked={picked.has(f.key)} onChange={(e) => toggle([f.key], e.target.checked)} />
                                    {f.label}
                                  </label>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {noneChosen && <p className="mt-2 text-xs text-red-600">Tick at least one field to download.</p>}
              {[].concat(request.note || []).length > 0 && (
                <div className="mt-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {[].concat(request.note).map((n) => <p key={n}>⚠ {n}</p>)}
                </div>
              )}
              {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            </div>

            {/* Buttons stay in view while a long list of fields scrolls. */}
            <div className={`flex shrink-0 flex-col-reverse gap-2 px-6 pb-6 sm:flex-row sm:justify-end ${fields?.length ? 'border-t border-slate-100 pt-4' : ''}`}>
                <button className="btn-secondary" disabled={busy} onClick={close}>Cancel</button>
                <button ref={confirmRef} className="btn-primary" disabled={busy || noneChosen} onClick={confirm}>
                  {busy ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                      Preparing…
                    </>
                  ) : (
                    <>
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" /></svg>
                      {error ? 'Try again' : 'Download'}
                    </>
                  )}
                </button>
            </div>
          </div>
        </div>
      )}
    </DownloadContext.Provider>
  );
}

export const useDownload = () => useContext(DownloadContext);
