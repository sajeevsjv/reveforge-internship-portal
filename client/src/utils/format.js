export const ordinalYear = (y) => (y ? `${y}${['th', 'st', 'nd', 'rd'][(y % 100 > 10 && y % 100 < 14) || y % 10 > 3 ? 0 : y % 10]} year` : '—');
export const formatDate = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  d ? new Date(d).toLocaleDateString('en-IN', opts) : '—';
export const formatDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

// Internship days are stored as calendar dates at UTC midnight, so format them in UTC.
export const formatDay = (d, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) =>
  d ? new Date(d).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' }) : '—';
export const formatDayLong = (d) => formatDay(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const todayInput = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

/** Same naming rule as the server: "Internship – 18 Dec 2026". */
export const internshipName = (d) =>
  `Internship – ${new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;
