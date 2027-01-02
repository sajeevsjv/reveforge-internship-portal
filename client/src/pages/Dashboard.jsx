import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import Spinner from '../components/Spinner';
import { formatDay, formatDayLong, ordinalYear } from '../utils/format';
import WarningCards from '../components/WarningCards';
import CallStatusCard from '../components/CallStatusCard';
import { useAuth } from '../context/AuthContext';
import AttendanceSummary from '../components/AttendanceSummary';

const CARDS = [
  { key: 'total', label: 'Total students', color: 'text-ink' },
  { key: 'eligible', label: 'Eligible (not yet called)', color: 'text-emerald-700' },
  { key: 'assigned', label: 'Assigned to a day', color: 'text-blue-700' },
  { key: 'completed', label: 'Internship completed', color: 'text-violet-700' },
  { key: 'absent', label: 'Absent (can be called again)', color: 'text-amber-700' },
];

function BarList({ title, rows, labelFn = (r) => r._id || 'Not specified', linkParam }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card p-5">
      <h3 className="mb-4 text-sm font-semibold text-slate-700">{title}</h3>
      {!rows.length && <p className="text-sm text-slate-400">No data yet</p>}
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={String(r._id)}>
            <div className="mb-1 flex justify-between text-sm">
              {linkParam && r._id != null ? (
                <Link className="text-slate-700 hover:text-violet-700" to={`/students?status=eligible&${linkParam}=${encodeURIComponent(r._id)}`}>
                  {labelFn(r)}
                </Link>
              ) : (
                <span className="text-slate-700">{labelFn(r)}</span>
              )}
              <span className="font-medium tabular-nums text-ink">{r.count}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full bg-violet-500" style={{ width: `${(r.count / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function InternshipsSection({ data, onOpen }) {
  const cards = [
    ['Internships conducted', data.conducted, 'text-violet-700'],
    ['Students trained (attended)', data.studentsTrained, 'text-emerald-700'],
    ['Average score', data.avgPercentage != null ? `${data.avgPercentage}%` : '—', 'text-violet-700'],
    ['Upcoming internships', data.upcoming, 'text-blue-700'],
  ];
  return (
    <div className="card mb-6 overflow-hidden">
      <div className="grid grid-cols-1 divide-y divide-slate-100 border-b border-slate-200 md:grid-cols-4 md:divide-x md:divide-y-0">
        {cards.map(([label, value, tone]) => (
          <div key={label} className="p-5">
            <div className="text-xs font-medium text-slate-500">{label}</div>
            <div className={`mt-2 text-3xl font-semibold tabular-nums ${tone}`}>{value}</div>
          </div>
        ))}
      </div>

      {data.awaitingCompletion.length > 0 && (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-800">
          {data.awaitingCompletion.length} past internship(s) not marked completed yet:{' '}
          {data.awaitingCompletion.map((d, i) => (
            <span key={d._id}>
              {i > 0 && ', '}
              <Link className="font-medium underline" to={`/days/${d._id}`}>{d.title}</Link>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between px-5 py-4">
        <h3 className="text-sm font-semibold text-slate-700">Internships conducted</h3>
        <Link className="text-sm text-violet-700 hover:underline" to="/days">All internship days →</Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead className="bg-slate-50">
            <tr>
              <th className="th">Internship</th>
              <th className="th">Day</th>
              <th className="th text-right">Assigned</th>
              <th className="th text-right">Present</th>
              <th className="th text-right">Absent</th>
              <th className="th text-right">Attendance</th>
              <th className="th text-right">Assessed</th>
              <th className="th text-right">Avg score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.list.map((d) => (
              <tr key={d._id} className="cursor-pointer hover:bg-violet-50/50" onClick={() => onOpen(d._id)}>
                <td className="td font-medium text-violet-700">{d.title}</td>
                <td className="td">{formatDay(d.date, { weekday: 'long', timeZone: 'UTC' })}</td>
                <td className="td text-right tabular-nums">{d.counts.total}</td>
                <td className="td text-right tabular-nums text-emerald-700">{d.counts.present}</td>
                <td className="td text-right tabular-nums text-amber-700">{d.counts.absent}</td>
                <td className="td text-right tabular-nums">{d.attendanceRate}%</td>
                <td className="td text-right tabular-nums text-violet-700">{d.counts.scored} / {d.counts.present}</td>
                <td className="td text-right tabular-nums">{d.counts.avgPercentage != null ? `${d.counts.avgPercentage}%` : '—'}</td>
              </tr>
            ))}
            {!data.list.length && (
              <tr><td colSpan={8} className="td py-8 text-center text-slate-400">No internships completed yet</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Today's internship, shown first on the dashboard on the day itself: attendance at a glance
 * (each number opens the day's list filtered to it) and how far marks entry has got.
 */
function TodayPanel({ day, venue }) {
  const c = day.counts;
  const marksPending = c.marksPending ?? c.present - c.scored;
  const dayLink = (q) => `/days/${day._id}${q ? `?${q}` : ''}`;
  return (
    <section className="card mb-6 overflow-hidden border-violet-200" aria-labelledby="today-title">
      <div className="bg-brand-gradient h-1" />
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-700">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              Today's internship
              <span className="rounded-full bg-violet-50 px-2 py-0.5 normal-case tracking-normal capitalize text-violet-700">{day.status}</span>
            </div>
            <h2 id="today-title" className="mt-1.5 text-xl font-semibold text-ink">{day.title}</h2>
            <p className="text-sm text-slate-500">{formatDayLong(day.date)} · {venue}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-secondary" to={dayLink('tab=marks')}>Enter marks</Link>
            <Link className="btn-primary" to={dayLink('tab=participants')}>Open day</Link>
          </div>
        </div>

        <AttendanceSummary className="mt-5" counts={c} active={null} linkTo={(key) => dayLink(`tab=participants${key === 'all' ? '' : `&show=${key}`}`)} />

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-4 text-sm">
          <span>
            <span className="font-semibold tabular-nums text-violet-700">{c.scored}</span>
            <span className="text-slate-500"> of {c.present} present have all marks</span>
          </span>
          {marksPending > 0 && (
            <Link className="font-medium text-amber-700 hover:underline" to={dayLink('tab=marks')}>{marksPending} still need marks →</Link>
          )}
          {c.avgPercentage != null && (
            <span className="text-slate-500">Average score <span className="font-semibold tabular-nums text-ink">{c.avgPercentage}%</span></span>
          )}
        </div>
      </div>
    </section>
  );
}

/** The next scheduled internship. */
function DayCard({ label, day }) {
  if (!day) {
    return (
      <div className="card flex items-center justify-between p-5">
        <div>
          <div className="text-xs font-medium text-slate-500">{label}</div>
          <div className="mt-1 font-semibold text-ink">Not scheduled yet</div>
        </div>
        <Link className="btn-secondary" to="/days">Schedule a day</Link>
      </div>
    );
  }
  return (
    <div className="card flex flex-wrap items-start justify-between gap-4 p-5">
      <div>
        <div className="text-xs font-medium text-slate-500">{label}</div>
        <div className="mt-1 font-semibold text-ink">{day.title} · {formatDayLong(day.date)}</div>
        <div className="mt-2 text-sm">
          <span className="text-lg font-semibold tabular-nums text-ink">{day.counts.total} / {day.capacity}</span>{' '}
          <span className="text-slate-500">Students assigned</span>
        </div>
      </div>
      <Link className="btn-secondary" to={`/days/${day._id}`}>Open day</Link>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get('/stats/dashboard').then((r) => r.data) });
  const { data: warnings } = useQuery({ queryKey: ['warnings'], queryFn: () => api.get('/stats/warnings').then((r) => r.data.cards) });
  if (isLoading) return <Spinner page />;
  if (!data) return null;

  const values = { total: data.total, ...data.status };

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`One-day internship program · ${data.org.venue}`} />
      {/* On an internship day its progress comes first; the calls for the next day follow. */}
      {data.currentDay && <TodayPanel day={data.currentDay} venue={data.org.venue} />}
      {isAdmin && <CallStatusCard />}
      <WarningCards cards={warnings} />
      <div className="mb-6">
        <DayCard label="Next internship" day={data.nextDay} />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        {CARDS.map((c, idx) => (
          <div key={c.key} className={`card p-4 sm:p-5 ${idx === 0 ? 'col-span-2 lg:col-span-1' : ''}`}>
            <div className="text-xs font-medium text-slate-500">{c.label}</div>
            <div className={`mt-2 text-3xl font-semibold tabular-nums ${c.color}`}>{values[c.key]}</div>
          </div>
        ))}
      </div>

      <InternshipsSection data={data.internships} onOpen={(id) => navigate(`/days/${id}`)} />


      <div className="grid gap-6 lg:grid-cols-3">
        <BarList title="Eligible students by interest" rows={data.eligibleByInterest} linkParam="interestedIn" />
        <BarList title="Eligible students by course" rows={data.eligibleByCourse} linkParam="course" />
        <BarList title="Eligible students by year" rows={data.eligibleByYear} labelFn={(r) => ordinalYear(r._id)} linkParam="year" />
      </div>

      <div className="card mt-6 overflow-hidden">
        <h3 className="border-b border-slate-200 px-5 py-4 text-sm font-semibold text-slate-700">Colleges</h3>
        <table className="w-full">
          <thead className="bg-slate-50">
            <tr><th className="th">College</th><th className="th text-right">Students</th><th className="th text-right">Eligible</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.byCollege.map((c) => (
              <tr key={c.collegeId}>
                <td className="td"><Link className="hover:text-violet-700" to={`/students?college=${c.collegeId}`}>{c.name}</Link></td>
                <td className="td text-right tabular-nums">{c.total}</td>
                <td className="td text-right tabular-nums">{c.eligible}</td>
              </tr>
            ))}
            {!data.byCollege.length && (
              <tr><td className="td text-slate-400" colSpan={3}>No students yet. <Link className="text-violet-700" to="/import">Import a CSV</Link></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
