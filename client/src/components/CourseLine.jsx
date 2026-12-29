import { ordinalYear } from '../utils/format';

/** "BCA · Computer Science · 2nd year", with a "No course" tag when the course isn't added. */
export default function CourseLine({ s, year = false }) {
  const rest = [s.department, year && s.year ? ordinalYear(s.year) : null].filter(Boolean).join(' · ');
  return (
    <>
      {s.course || <span className="rounded bg-amber-100 px-1 py-px text-[10px] font-semibold text-amber-800">No course</span>}
      {rest && ` · ${rest}`}
    </>
  );
}
