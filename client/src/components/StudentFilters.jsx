import { useState } from 'react';
import { ordinalYear } from '../utils/format';

const cap = (s) => s[0].toUpperCase() + s.slice(1);

export const FILTER_DEFS = {
  college: { label: 'College', all: 'All colleges', options: (f) => f.colleges.map((c) => ({ value: c._id, label: c.name })) },
  course: { label: 'Course', all: 'All courses', options: (f) => f.courses },
  department: { label: 'Department', all: 'All departments', options: (f) => f.departments },
  year: { label: 'Year', all: 'Any year', options: (f) => f.years.map((y) => ({ value: y, label: ordinalYear(y) })) },
  yearOfPassing: { label: 'Year of passing', all: 'Any passing year', options: (f) => f.yearsOfPassing },
  interestedIn: { label: 'Interested in', all: 'All interests', options: (f) => f.interests },
  place: { label: 'Place', all: 'All places', options: (f) => f.places },
  status: { label: 'Status', all: 'Any status', options: (f) => f.statuses.map((s) => ({ value: s, label: cap(s) })) },
};

function FilterSelect({ def, value, opts, onChange, compact }) {
  return (
    <select
      aria-label={def.label}
      className={`input py-1.5 ${compact ? 'sm:w-auto sm:min-w-[150px] sm:max-w-[230px]' : ''} ${value ? 'border-violet-400 bg-violet-50 text-violet-800' : ''}`}
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{def.all}</option>
      {opts &&
        def.options(opts).map((o) => {
          const opt = typeof o === 'object' ? o : { value: o, label: o };
          return <option key={opt.value} value={opt.value}>{opt.label}</option>;
        })}
    </select>
  );
}

/**
 * Minimal filter row: a few `primary` dropdowns always visible, everything else behind
 * "More filters". `extraMore` adds custom fields to that panel; `extraActive` counts them.
 */
export default function StudentFilters({
  options,
  values,
  onChange,
  primary = ['college', 'course', 'status'],
  more = ['department', 'year', 'yearOfPassing', 'interestedIn', 'place'],
  statuses,
  leading,
  extraMore,
  extraActive = 0,
}) {
  const opts = options && statuses ? { ...options, statuses } : options;
  const moreActive = more.filter((k) => values[k]).length + extraActive;
  const [open, setOpen] = useState(moreActive > 0);

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        {leading}
        {primary.map((key) => (
          <FilterSelect key={key} def={FILTER_DEFS[key]} value={values[key]} opts={opts} onChange={(v) => onChange(key, v)} compact />
        ))}
        {(more.length > 0 || extraMore) && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
              open || moreActive ? 'border-violet-300 bg-violet-50 text-violet-700' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            {open ? 'Fewer filters' : 'More filters'}
            {moreActive > 0 && <span className="rounded-full bg-violet-600 px-1.5 text-xs text-white">{moreActive}</span>}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-4">
          {more.map((key) => (
            <div key={key}>
              <label className="label">{FILTER_DEFS[key].label}</label>
              <FilterSelect def={FILTER_DEFS[key]} value={values[key]} opts={opts} onChange={(v) => onChange(key, v)} />
            </div>
          ))}
          {extraMore}
        </div>
      )}
    </div>
  );
}

/** Search box with an icon, used at the top of list pages. */
export function SearchBox({ value, onChange, placeholder = 'Search…', className = '' }) {
  return (
    <div className={`relative ${className}`}>
      <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round">
        <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
      </svg>
      <input className="input pl-9" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600" onClick={() => onChange('')} aria-label="Clear search">
          ✕
        </button>
      )}
    </div>
  );
}
