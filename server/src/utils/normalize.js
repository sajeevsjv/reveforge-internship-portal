// Helpers that turn messy CSV / form values into clean, consistent data.

const collapse = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

export const clean = (v) => {
  const s = collapse(v);
  return s === '' ? undefined : s;
};

/** Indian mobile: strips spaces/dashes, +91 / 91 / 0 prefixes. Returns 10 digits or null. */
export function normalizePhone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** Returns { value, invalid } — invalid emails are dropped, not fatal (email is optional). */
export function normalizeEmail(v) {
  const s = collapse(v).toLowerCase();
  if (!s) return { value: undefined, invalid: false };
  return EMAIL_RE.test(s) ? { value: s, invalid: false } : { value: undefined, invalid: true };
}

/** "3rd year" -> 3, "Year 2" -> 2, "final" -> null */
export function normalizeYear(v) {
  const m = collapse(v).match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  return n >= 1 && n <= 6 ? n : null;
}

export function normalizePassingYear(v) {
  const m = collapse(v).match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : null;
}

const upperFirst = (w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w);

/** Person names: "THEERTHARAJ KV" -> "Theertharaj KV", "sreesanth c" -> "Sreesanth C" */
export function formatName(v) {
  const s = clean(v);
  if (!s) return undefined;
  return s
    .split(' ')
    .map((w) => (w.replace(/\./g, '').length <= 2 ? w.toUpperCase() : upperFirst(w)))
    .join(' ');
}

/** Places: "PONNANI" -> "Ponnani", "Vailathur tirur" -> "Vailathur Tirur" */
export function formatPlace(v) {
  const s = clean(v);
  if (!s) return undefined;
  return s.split(' ').map(upperFirst).join(' ');
}

const ABBREVIATIONS = new Set([
  'ai', 'it', 'cs', 'cse', 'ece', 'eee', 'ba', 'bba', 'bca', 'bsc', 'msc', 'bcom', 'mcom', 'mba', 'mca', 'b.com', 'm.com', 'b.sc', 'm.sc', 'ml',
]);

const DEPARTMENT_ALIASES = {
  cs: 'Computer Science',
  'bsc cs': 'Computer Science',
  'b.sc cs': 'Computer Science',
  'computer science': 'Computer Science',
  'computer sci': 'Computer Science',
  'b com': 'Commerce',
  'b.com': 'Commerce',
  bcom: 'Commerce',
  'ba english': 'English',
  'ba englisg': 'English',
  'b com finance': 'Finance',
  'bcom finance': 'Finance',
};

const SMALL_WORDS = new Set(['and', 'of', 'in', '&', 'with']);

/** Departments / branches: alias common variants, keep abbreviations uppercase. */
export function formatDepartment(v) {
  const s = clean(v);
  if (!s) return undefined;
  const key = s.toLowerCase();
  if (DEPARTMENT_ALIASES[key]) return DEPARTMENT_ALIASES[key];
  return s
    .split(' ')
    .map((w, i) => {
      const lw = w.toLowerCase();
      if (ABBREVIATIONS.has(lw)) return w.toUpperCase();
      if (i > 0 && SMALL_WORDS.has(lw)) return lw;
      return upperFirst(w);
    })
    .join(' ');
}

// Spellings that mean the same thing in college names ("Govt" = "Government").
const COLLEGE_WORDS = {
  govt: 'government', gov: 'government', gvt: 'government', govern: 'government',
  coll: 'college', clg: 'college', colg: 'college',
  sci: 'science', sciences: 'science',
  engg: 'engineering', engineerin: 'engineering',
  univ: 'university', uni: 'university',
  inst: 'institute', instt: 'institute',
  tech: 'technology', technologies: 'technology',
  mgmt: 'management', mgt: 'management',
  hss: 'higher secondary school',
  st: 'saint', snt: 'saint',
};
// Words that add nothing when telling colleges apart ("Arts & Science" = "Arts and Science" = "Arts Science").
const COLLEGE_FILLER = new Set(['and', 'of', 'the', 'for', 'at', 'in']);

/**
 * Key used to match the same college regardless of case, spacing, punctuation, "&" / "and"
 * and common abbreviations: "GOVT ARTS AND SCIENCE COLLEGE" = "Government Arts & Science College".
 */
export const collegeKey = (name) =>
  collapse(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => COLLEGE_WORDS[w] || w)
    .join(' ')
    .split(' ')
    .filter((w) => w && !COLLEGE_FILLER.has(w))
    .join(' ');

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
