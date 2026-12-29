import { useState } from 'react';
import { Link } from 'react-router-dom';

const TONES = {
  warn: { box: 'border-amber-200 bg-amber-50', icon: 'bg-amber-100 text-amber-700', title: 'text-amber-900', text: 'text-amber-800', link: 'text-amber-900' },
  info: { box: 'border-violet-200 bg-violet-50', icon: 'bg-violet-100 text-violet-700', title: 'text-violet-900', text: 'text-violet-800', link: 'text-violet-800' },
};

/** One "needs attention" card. Use `children` for custom actions (buttons) instead of links. */
export function WarningCard({ tone = 'warn', title, text, actions = [], onDismiss, children }) {
  const t = TONES[tone] || TONES.warn;
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${t.box}`} role="status">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${t.icon}`}>{tone === 'info' ? 'i' : '!'}</span>
      <div className="min-w-0 flex-1">
        <div className={`text-sm font-semibold ${t.title}`}>{title}</div>
        {text && <p className={`mt-0.5 text-xs leading-relaxed ${t.text}`}>{text}</p>}
        {(actions.length > 0 || children) && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
            {actions.map((a) => (
              <Link key={a.to + a.label} to={a.to} className={`underline-offset-2 hover:underline ${t.link}`}>{a.label} →</Link>
            ))}
            {children}
          </div>
        )}
      </div>
      {onDismiss && <button className="text-sm opacity-50 hover:opacity-100" onClick={onDismiss} aria-label="Hide">✕</button>}
    </div>
  );
}

/** A list of cards from the server ({ key, tone, title, text, actions }). Hidden cards stay hidden until reload. */
export default function WarningCards({ cards, className = 'mb-5' }) {
  const [hidden, setHidden] = useState([]);
  const visible = (cards || []).filter((c) => !hidden.includes(c.key));
  if (!visible.length) return null;
  return (
    <div className={`grid gap-3 lg:grid-cols-2 ${className}`}>
      {visible.map((c) => (
        <WarningCard key={c.key} {...c} onDismiss={() => setHidden((h) => [...h, c.key])} />
      ))}
    </div>
  );
}
