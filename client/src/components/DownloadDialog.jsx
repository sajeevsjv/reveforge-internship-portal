import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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
 */
export function DownloadProvider({ children }) {
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirmRef = useRef(null);

  const download = useCallback((req) => {
    setError('');
    setBusy(false);
    setRequest(req);
  }, []);

  const close = useCallback(() => {
    if (!busy) setRequest(null);
  }, [busy]);

  useEffect(() => {
    if (!request) return undefined;
    confirmRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [request, close]);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await downloadFile(request.url, request.fileName);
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
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="bg-brand-gradient h-1.5" />
            <div className="p-6">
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
              {[].concat(request.note || []).length > 0 && (
                <div className="mt-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {[].concat(request.note).map((n) => <p key={n}>⚠ {n}</p>)}
                </div>
              )}
              {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button className="btn-secondary" disabled={busy} onClick={close}>Cancel</button>
                <button ref={confirmRef} className="btn-primary" disabled={busy} onClick={confirm}>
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
        </div>
      )}
    </DownloadContext.Provider>
  );
}

export const useDownload = () => useContext(DownloadContext);
