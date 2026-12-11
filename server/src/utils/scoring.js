export const ROUNDS = ['aptitude', 'gd', 'hr'];
export const ROUND_LABELS = { aptitude: 'Aptitude & Logical', gd: 'Group Discussion', hr: 'HR Interview' };

const hasMarks = (round) => round?.marks !== undefined && round?.marks !== null;

export const maxTotal = (day) => ROUNDS.reduce((sum, r) => sum + day.maxMarks[r], 0);

/**
 * This is an assessment of each student's current level, so there is no pass/fail or grade.
 * Total is the sum of the rounds entered so far; percentage is given once all three have marks.
 */
export function computeScores(internship, day) {
  const entered = ROUNDS.filter((r) => hasMarks(internship?.[r]));
  const total = entered.length ? entered.reduce((sum, r) => sum + internship[r].marks, 0) : undefined;
  if (entered.length < ROUNDS.length) return { total, percentage: undefined };
  return { total, percentage: Math.round((total / maxTotal(day)) * 10000) / 100 };
}
