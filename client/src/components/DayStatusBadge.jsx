const STYLES = {
  planned: 'bg-sky-50 text-sky-700 ring-sky-200',
  ongoing: 'bg-amber-50 text-amber-700 ring-amber-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
};

export default function DayStatusBadge({ status }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${STYLES[status]}`}>
      {status}
    </span>
  );
}
