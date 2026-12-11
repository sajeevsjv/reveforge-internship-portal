import { ordinalYear } from '../utils/format';

const cap = (s) => s[0].toUpperCase() + s.slice(1);

export const FILTER_DEFS = {
  college: { label: 'College', options: (f) => f.colleges.map((c) => ({ value: c._id, label: c.name })) },
  course: { label: 'Course', options: (f) => f.courses },
  department: { label: 'Department', options: (f) => f.departments },
  year: { label: 'Year', options: (f) => f.years.map((y) => ({ value: y, label: ordinalYear(y) })) },
  yearOfPassing: { label: 'Year of passing', options: (f) => f.yearsOfPassing },
  interestedIn: { label: 'Interested in', options: (f) => f.interests },
  place: { label: 'Place', options: (f) => f.places },
  status: { label: 'Status', options: (f) => f.statuses.map((s) => ({ value: s, label: cap(s) })) },
};

/** A grid of dropdown filters. `statuses` overrides which statuses are offered. */
export default function StudentFilters({ options, values, onChange, keys = Object.keys(FILTER_DEFS), statuses }) {
  const opts = options && statuses ? { ...options, statuses } : options;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
      {keys.map((key) => {
        const def = FILTER_DEFS[key];
        return (
          <div key={key}>
            <label className="label">{def.label}</label>
            <select className="input" value={values[key] || ''} onChange={(e) => onChange(key, e.target.value)}>
              <option value="">All</option>
              {opts &&
                def.options(opts).map((o) => {
                  const opt = typeof o === 'object' ? o : { value: o, label: o };
                  return <option key={opt.value} value={opt.value}>{opt.label}</option>;
                })}
            </select>
          </div>
        );
      })}
    </div>
  );
}
