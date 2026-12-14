import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isUncertainError } from '../api/client';
import PageHeader from '../components/PageHeader';
import Spinner from '../components/Spinner';
import DayForm from '../components/DayForm';
import DayStatusBadge from '../components/DayStatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatDay } from '../utils/format';

const TABS = [
  { key: '', label: 'All' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
];

export default function InternshipDays() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [when, setWhen] = useState('');
  const [creating, setCreating] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['days', when],
    queryFn: () => api.get(`/days${when ? `?when=${when}` : ''}`).then((r) => r.data),
  });

  const create = async (body) => {
    let day;
    try {
      ({ data: day } = await api.post('/days', body));
    } catch (err) {
      // No clear answer (502, timeout, dropped connection): the day may have been created anyway.
      // Look it up by date before showing an error, so the user isn't told it failed when it didn't.
      if (!isUncertainError(err)) throw err;
      day = await api.get('/days')
        .then((r) => r.data.items.find((d) => String(d.date).slice(0, 10) === body.date))
        .catch(() => null);
      if (!day) throw err;
    }
    qc.invalidateQueries({ queryKey: ['days'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    navigate(`/days/${day._id}`);
  };

  return (
    <>
      <PageHeader
        title="Internship Days"
        subtitle={`Weekly one-day internships at ${data?.venue || 'the office'}`}
        actions={isAdmin && !creating && <button className="btn-primary" onClick={() => setCreating(true)}>+ New internship day</button>}
      />

      {creating && <DayForm onSubmit={create} onCancel={() => setCreating(false)} submitLabel="Create day" />}

      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setWhen(t.key)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${when === t.key ? 'border-violet-700 text-violet-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <Spinner />
      ) : !data.items.length ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          No {when ? `${when} ` : ''}internship days.{isAdmin && when !== 'past' && ' Create one to start assigning students.'}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((d) => {
            const c = d.counts;
            const pct = Math.min(100, (c.total / d.capacity) * 100);
            return (
              <Link key={d._id} to={`/days/${d._id}`} className="card block p-5 transition hover:border-violet-300 hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-lg font-semibold text-ink">{d.title}</div>
                    <div className="text-sm text-slate-500">{formatDay(d.date, { weekday: 'long', timeZone: 'UTC' })}</div>
                  </div>
                  <DayStatusBadge status={d.status} />
                </div>
                <div className="mt-4 flex justify-between text-xs text-slate-500">
                  <span>Seats filled</span>
                  <span className="font-medium text-slate-800">{c.total} / {d.capacity}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-slate-100">
                  <div className={`h-2 rounded-full ${pct >= 100 ? 'bg-emerald-500' : 'bg-violet-500'}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                  {[
                    ['Present', c.present, 'text-emerald-700'],
                    ['Absent', c.absent, 'text-amber-700'],
                    ['Assessed', c.scored, 'text-violet-700'],
                  ].map(([label, n, tone]) => (
                    <div key={label} className="rounded-lg bg-slate-50 py-2">
                      <div className={`text-base font-semibold ${tone}`}>{n}</div>
                      <div className="text-slate-500">{label}</div>
                    </div>
                  ))}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
