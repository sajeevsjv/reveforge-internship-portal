const STYLES = {
  eligible: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  assigned: 'bg-blue-50 text-blue-700 ring-blue-200',
  completed: 'bg-violet-50 text-violet-700 ring-violet-200',
  absent: 'bg-amber-50 text-amber-700 ring-amber-200',
};

export default function StatusBadge({ status }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${STYLES[status] || 'bg-slate-100 text-slate-600 ring-slate-200'}`}>
      {status}
    </span>
  );
}
