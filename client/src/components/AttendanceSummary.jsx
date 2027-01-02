import { Link } from 'react-router-dom';

/**
 * Total / Present / Absent / Not marked for one internship day, with a bar showing the split.
 * Each number is a shortcut: give `onPick(key)` (buttons) or `linkTo(key)` (links).
 * `active` highlights the chosen one; key 'all' is the total.
 */
export const ATTENDANCE_KEYS = ['all', 'present', 'absent', 'pending'];

export default function AttendanceSummary({ counts: c, active = 'all', onPick, linkTo, className = '' }) {
  const tiles = [
    { key: 'all', label: 'Total students', value: c.total, tone: 'text-ink', ring: 'ring-violet-300 bg-violet-50/60' },
    { key: 'present', label: 'Present', value: c.present, tone: 'text-emerald-700', ring: 'ring-emerald-300 bg-emerald-50/70' },
    { key: 'absent', label: 'Absent', value: c.absent, tone: 'text-amber-700', ring: 'ring-amber-300 bg-amber-50/70' },
    { key: 'pending', label: 'Not marked yet', value: c.pending, tone: c.pending ? 'text-slate-700' : 'text-slate-400', ring: 'ring-slate-300 bg-slate-50' },
  ];
  const pct = (n) => (c.total ? (n / c.total) * 100 : 0);
  const marked = c.present + c.absent;

  return (
    <div className={className}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {tiles.map((t) => {
          const selected = (onPick || linkTo) && active === t.key;
          const cls = `group rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-violet-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${selected ? `ring-2 ${t.ring} border-transparent` : ''}`;
          const body = (
            <>
              <div className="text-xs font-medium text-slate-500">{t.label}</div>
              <div className={`mt-0.5 text-2xl font-semibold tabular-nums sm:text-3xl ${t.tone}`}>{t.value}</div>
            </>
          );
          if (linkTo) return <Link key={t.key} to={linkTo(t.key)} className={cls}>{body}</Link>;
          if (onPick) return <button key={t.key} type="button" aria-pressed={selected} onClick={() => onPick(t.key)} className={cls}>{body}</button>;
          return <div key={t.key} className={cls}>{body}</div>;
        })}
      </div>

      {c.total > 0 && (
        <div className="mt-3">
          <div className="flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${c.present} present, ${c.absent} absent, ${c.pending} not marked of ${c.total}`}>
            <div className="bg-emerald-500 transition-all" style={{ width: `${pct(c.present)}%` }} />
            <div className="bg-amber-400 transition-all" style={{ width: `${pct(c.absent)}%` }} />
          </div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-slate-500">
            <span>Attendance marked for {marked} of {c.total}</span>
            {marked > 0 && <span>{Math.round((c.present / marked) * 100)}% of those marked are present</span>}
          </div>
        </div>
      )}
    </div>
  );
}
