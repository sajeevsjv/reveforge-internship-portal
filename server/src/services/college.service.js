import { College } from '../models/College.js';
import { collegeKey } from '../utils/normalize.js';

/** Map of key -> college id for the given keys, matching a college's own key or one of its aliases. */
export async function findCollegesByKeys(keys) {
  const list = [...new Set(keys)].filter(Boolean);
  const out = new Map();
  if (!list.length) return out;
  const found = await College.find({ $or: [{ key: { $in: list } }, { aliases: { $in: list } }] }).select('key aliases').lean();
  const wanted = new Set(list);
  for (const c of found) {
    for (const k of [c.key, ...(c.aliases || [])]) if (wanted.has(k) && !out.has(k)) out.set(k, c._id);
  }
  return out;
}

/** The college a typed name belongs to (by key or alias), or null. */
export async function findCollegeByName(name) {
  const key = collegeKey(name);
  if (!key) return null;
  return College.findOne({ $or: [{ key }, { aliases: key }] }).lean();
}

/**
 * Brings stored keys up to date after the matching rules change. Safe to run on every start.
 * If two colleges now share a key they are left as they are: the Colleges page shows them as
 * possible duplicates to merge.
 */
export async function syncCollegeKeys() {
  const colleges = await College.find().select('name key').lean();
  const taken = new Set(colleges.map((c) => c.key));
  let updated = 0;
  for (const c of colleges) {
    const key = collegeKey(c.name);
    if (!key || key === c.key || taken.has(key)) continue;
    await College.updateOne({ _id: c._id }, { $set: { key }, $addToSet: { aliases: c.key } });
    taken.delete(c.key);
    taken.add(key);
    updated += 1;
  }
  return updated;
}

// ------------------------------------------------------------------ similarity

// Words most college names share; they don't tell two colleges apart.
const GENERIC = new Set([
  'college', 'arts', 'science', 'government', 'institute', 'engineering', 'technology', 'university',
  'autonomous', 'school', 'management', 'studies', 'higher', 'secondary', 'polytechnic', 'aided',
  'self', 'financing', 'centre', 'center', 'research', 'advanced', 'applied', 'commerce', 'women', 'womens',
]);

function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** True when two college keys probably name the same college (typos, a shorter form, …). */
export function similarKeys(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const longer = Math.max(a.length, b.length);
  // Small spelling differences: "thavanur" / "tavanur".
  if (longer >= 12 && Math.abs(a.length - b.length) <= longer * 0.15 && 1 - levenshtein(a, b) / longer >= 0.85) return true;
  // One name is a shorter form of the other: "MES" / "MES Ponnani College".
  const ta = a.split(' ');
  const tb = b.split(' ');
  const [small, big] = ta.length <= tb.length ? [ta, new Set(tb)] : [tb, new Set(ta)];
  const distinctive = small.filter((w) => !GENERIC.has(w));
  return distinctive.length > 0 && small.every((w) => big.has(w));
}

/** Colleges from the list that look like the same college as `key` (excluding `exceptId`). */
export function similarColleges(key, colleges, exceptId) {
  return colleges.filter(
    (c) => String(c._id) !== String(exceptId) && [c.key, ...(c.aliases || [])].some((k) => similarKeys(key, k))
  );
}
