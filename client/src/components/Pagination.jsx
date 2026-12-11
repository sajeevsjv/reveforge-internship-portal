export default function Pagination({ page, pages, total, limit, onChange }) {
  if (!total) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
      <span>
        Showing <b>{from}</b>–<b>{to}</b> of <b>{total.toLocaleString('en-IN')}</b>
      </span>
      <div className="flex items-center gap-2">
        <button className="btn-secondary px-3 py-1.5" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </button>
        <span className="hidden tabular-nums sm:inline">
          Page {page} / {pages}
        </span>
        <button className="btn-secondary px-3 py-1.5" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
