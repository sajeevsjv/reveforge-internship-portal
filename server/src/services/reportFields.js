import { maxTotal } from '../utils/scoring.js';
import { ApiError } from '../utils/ApiError.js';
import { callText } from './call.service.js';

/**
 * The fields the student assessment report can export, for CSV and Excel.
 * People pick from this list in the download dialog (?fields=name,phone,...).
 * `admin` fields (call logs) are only offered to and exported for admins.
 */
const dayText = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const stamp = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const marks = (s, r) => s.internship?.[r]?.marks ?? null;
const day = (s) => s.internship?.day;

export const TABLE_FIELDS = [
  { key: 'name', header: 'Name', group: 'Student', width: 24, get: (s) => s.name },
  { key: 'phone', header: 'Phone', group: 'Student', width: 13, get: (s) => s.phone },
  { key: 'email', header: 'Email', group: 'Student', width: 26, get: (s) => s.email || '' },
  { key: 'college', header: 'College', group: 'Student', width: 34, get: (s) => s.college?.name || '' },
  { key: 'course', header: 'Course', group: 'Student', width: 20, get: (s) => s.course || '' },
  { key: 'department', header: 'Department', group: 'Student', width: 18, get: (s) => s.department || '' },
  { key: 'year', header: 'Year', group: 'Student', width: 6, get: (s) => s.year ?? null },
  { key: 'yearOfPassing', header: 'Year of passing', group: 'Student', width: 10, get: (s) => s.yearOfPassing ?? null },
  { key: 'interestedIn', header: 'Interested in', group: 'Student', width: 24, get: (s) => s.interestedIn || '' },
  { key: 'place', header: 'Place', group: 'Student', width: 14, get: (s) => s.place || '' },
  { key: 'status', header: 'Status', group: 'Student', width: 11, get: (s) => s.internshipStatus || '' },

  { key: 'internship', header: 'Internship', group: 'Internship and marks', width: 24, get: (s) => day(s)?.title || '' },
  { key: 'date', header: 'Internship date', group: 'Internship and marks', width: 13, get: (s) => dayText(day(s)?.date) },
  { key: 'attendance', header: 'Attendance', group: 'Internship and marks', width: 11, get: (s) => s.internship?.attendance || '' },
  { key: 'aptitude', header: 'Aptitude', group: 'Internship and marks', width: 9, get: (s) => marks(s, 'aptitude') },
  { key: 'aptitudeMax', header: 'Aptitude max', group: 'Internship and marks', width: 9, get: (s) => day(s)?.maxMarks.aptitude ?? null },
  { key: 'gd', header: 'GD', group: 'Internship and marks', width: 8, get: (s) => marks(s, 'gd') },
  { key: 'gdMax', header: 'GD max', group: 'Internship and marks', width: 8, get: (s) => day(s)?.maxMarks.gd ?? null },
  { key: 'hr', header: 'HR', group: 'Internship and marks', width: 8, get: (s) => marks(s, 'hr') },
  { key: 'hrMax', header: 'HR max', group: 'Internship and marks', width: 8, get: (s) => day(s)?.maxMarks.hr ?? null },
  { key: 'total', header: 'Total', group: 'Internship and marks', width: 8, get: (s) => s.internship?.total ?? null },
  { key: 'totalMax', header: 'Total max', group: 'Internship and marks', width: 9, get: (s) => (day(s) ? maxTotal(day(s)) : null) },
  { key: 'percentage', header: 'Percentage', group: 'Internship and marks', width: 10, get: (s) => s.internship?.percentage ?? null },
  { key: 'remarks', header: 'Remarks', group: 'Internship and marks', width: 36, get: (s) => s.internship?.overallRemarks || '' },
  { key: 'commonRemarks', header: 'Common remarks', group: 'Internship and marks', width: 36, get: (s) => day(s)?.commonRemarks || '' },

  { key: 'callResult', header: 'Last call result', group: 'Last call', admin: true, width: 16, get: (s) => callText(s.call).result },
  { key: 'callDay', header: 'Called for', group: 'Last call', admin: true, width: 13, get: (s) => dayText(s.call?.day?.date) },
  { key: 'callAt', header: 'Last called on', group: 'Last call', admin: true, width: 17, get: (s) => stamp(s.call?.at) },
  { key: 'callAttempts', header: 'Calls', group: 'Last call', admin: true, width: 7, get: (s) => s.call?.attempts ?? null },
  { key: 'callRemarks', header: 'Call remarks', group: 'Last call', admin: true, width: 40, get: (s) => s.call?.remarks || '' },
  { key: 'followUpAt', header: 'Follow-up on', group: 'Last call', admin: true, width: 17, get: (s) => stamp(s.call?.followUpAt) },
  { key: 'followUpRemarks', header: 'Follow-up remarks', group: 'Last call', admin: true, width: 34, get: (s) => s.call?.followUpRemarks || '' },
];

/** Column keys the PDF table offers (its layout is fixed; these can be left out). */
export const PDF_FIELDS = [
  { key: 'name', header: 'Name', group: 'Student' },
  { key: 'phone', header: 'Phone', group: 'Student' },
  { key: 'college', header: 'College', group: 'Student' },
  { key: 'course', header: 'Course', group: 'Student' },
  { key: 'year', header: 'Year', group: 'Student' },
  { key: 'internship', header: 'Internship date', group: 'Internship and marks' },
  { key: 'aptitude', header: 'Aptitude', group: 'Internship and marks' },
  { key: 'gd', header: 'GD', group: 'Internship and marks' },
  { key: 'hr', header: 'HR', group: 'Internship and marks' },
  { key: 'total', header: 'Total', group: 'Internship and marks' },
  { key: 'percentage', header: 'Score %', group: 'Internship and marks' },
  { key: 'call', header: 'Last call', group: 'Last call', admin: true },
];

const allowed = (list, admin) => list.filter((f) => admin || !f.admin);

/** For the download dialog: what each format can include. */
export const fieldChoices = (admin) => {
  const view = (list) => allowed(list, admin).map(({ key, header, group }) => ({ key, label: header, group }));
  return { table: view(TABLE_FIELDS), pdf: view(PDF_FIELDS) };
};

/**
 * The fields chosen in ?fields=a,b,c, in the list's own order. No `fields` means every field.
 * Unknown keys are ignored; choosing none is an error.
 */
export function pickFields(list, raw, admin) {
  const avail = allowed(list, admin);
  if (raw === undefined || raw === null || String(raw).trim() === '') return avail;
  const wanted = new Set(String(raw).split(',').map((k) => k.trim()).filter(Boolean));
  const picked = avail.filter((f) => wanted.has(f.key));
  if (!picked.length) throw new ApiError(400, 'Choose at least one field to download.');
  return picked;
}
