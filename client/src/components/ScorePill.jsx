/** Score with a colour cue: an assessment, so no pass/fail, just a quick visual scale. */
export default function ScorePill({ value }) {
  const tone = value >= 75 ? 'bg-emerald-50 text-emerald-700' : value >= 50 ? 'bg-violet-50 text-violet-700' : 'bg-amber-50 text-amber-700';
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums ${tone}`}>{value}%</span>;
}
