export default function Spinner({ full = false, label = 'Loading…' }) {
  const el = (
    <div className="flex items-center gap-3 text-sm text-slate-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-200 border-t-violet-700" />
      {label}
    </div>
  );
  return full ? <div className="flex h-screen items-center justify-center">{el}</div> : <div className="p-6">{el}</div>;
}
