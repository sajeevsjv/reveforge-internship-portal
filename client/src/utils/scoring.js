// Mirrors server/src/utils/scoring.js. Assessment only: no pass/fail or grade.
export const ROUNDS = ['aptitude', 'gd', 'hr'];
export const ROUND_LABELS = { aptitude: 'Aptitude & Logical', gd: 'Group Discussion', hr: 'HR Interview' };
export const ROUND_SHORT = { aptitude: 'Aptitude', gd: 'GD', hr: 'HR' };

export const maxTotal = (day) => ROUNDS.reduce((s, r) => s + (day?.maxMarks?.[r] || 0), 0);

/** marks: { aptitude, gd, hr } as numbers or null */
export function computeScores(marks, day) {
  const entered = ROUNDS.filter((r) => marks[r] !== null && marks[r] !== undefined);
  const total = entered.length ? entered.reduce((s, r) => s + marks[r], 0) : null;
  if (entered.length < ROUNDS.length) return { total, percentage: null };
  return { total, percentage: Math.round((total / maxTotal(day)) * 10000) / 100 };
}
