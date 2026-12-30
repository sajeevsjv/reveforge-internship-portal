// Labels and colours for availability calls (shared by the Students list, the call panel and the profile).

export const CALL_STATUS = {
  answered: { label: 'Answered', short: 'Answered', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  not_answered: { label: 'Not answered', short: 'No answer', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  busy: { label: 'Busy', short: 'Busy', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  switched_off: { label: 'Switched off / not reachable', short: 'Switched off', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  call_back: { label: 'Asked to call back', short: 'Call back', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  wrong_number: { label: 'Wrong number', short: 'Wrong number', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

export const AVAILABILITY = {
  available: { label: 'Available', icon: '✅', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  not_sure: { label: 'Not sure, will confirm', short: 'Not sure', icon: '🤔', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  not_available: { label: 'Not available', icon: '❌', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

// Tabs of the Students list in calling mode, in order.
export const CALL_TABS = [
  ['', 'All'],
  ['not_called', 'Not called'],
  ['followup', 'Follow-up due'],
  ['available', 'Available'],
  ['not_sure', 'Not sure'],
  ['not_available', 'Not available'],
  ['not_reached', 'Not reached'],
  ['wrong_number', 'Wrong number'],
];

// Statuses that need another try: the follow-up defaults to tomorrow.
export const NEEDS_FOLLOW_UP = ['not_answered', 'busy', 'switched_off', 'call_back'];

export function Pill({ cls, children, title }) {
  return <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>{children}</span>;
}

/** Latest call outcome: availability when answered, otherwise the call status. */
export function CallOutcome({ call }) {
  if (!call) return <span className="text-xs text-slate-400">Not called</span>;
  if (call.status === 'answered' && call.availability) {
    const a = AVAILABILITY[call.availability];
    return <Pill cls={a.cls}>{a.icon} {a.short || a.label}</Pill>;
  }
  const s = CALL_STATUS[call.status] || CALL_STATUS.not_answered;
  return <Pill cls={s.cls}>{s.short}{call.attempts > 1 ? ` ×${call.attempts}` : ''}</Pill>;
}

/** "10:30 am tomorrow" style follow-up text; red when overdue. */
export function FollowUp({ at }) {
  if (!at) return <span className="text-slate-400">—</span>;
  const d = new Date(at);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayDiff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - startOfToday) / 86_400_000);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const label = dayDiff === 0 ? `Today ${time}` : dayDiff === 1 ? `Tomorrow ${time}` : dayDiff === -1 ? `Yesterday ${time}`
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ` ${time}`;
  const overdue = d < now;
  return <span className={`whitespace-nowrap text-xs ${overdue ? 'font-semibold text-red-600' : 'text-slate-600'}`}>{overdue && '⚠ '}{label}</span>;
}

/** Phone as a tap-to-call link plus a WhatsApp link (India numbers). */
export function PhoneLinks({ phone }) {
  if (!phone) return null;
  const stop = (e) => e.stopPropagation();
  return (
    <span className="inline-flex items-center gap-2">
      <a href={`tel:+91${phone}`} onClick={stop} className="tabular-nums text-violet-700 hover:underline" title="Call">{phone}</a>
      <a href={`https://wa.me/91${phone}`} target="_blank" rel="noreferrer" onClick={stop} title="WhatsApp"
        className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100">WA</a>
    </span>
  );
}

// Values for <input type="datetime-local"> (local time).
const pad = (n) => String(n).padStart(2, '0');
export const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const tomorrowAt10 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
};

/** A selectable choice button (call status, availability). */
export function Chip({ active, onClick, children, tone = 'violet' }) {
  const on = {
    violet: 'border-violet-600 bg-violet-600 text-white',
    green: 'border-emerald-600 bg-emerald-600 text-white',
    red: 'border-red-600 bg-red-600 text-white',
    amber: 'border-amber-500 bg-amber-500 text-white',
  }[tone];
  return (
    <button type="button" onClick={onClick}
      className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${active ? on : 'border-slate-300 bg-white text-slate-700 hover:border-violet-400 hover:bg-violet-50'}`}>
      {children}
    </button>
  );
}
