import ExcelJS from 'exceljs';
import { env } from '../config/env.js';
import { maxTotal } from '../utils/scoring.js';

const dayText = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const marks = (s, r) => s.internship?.[r]?.marks ?? null;

const baseColumns = [
  { header: 'Name', key: 'name', width: 24 },
  { header: 'Phone', key: 'phone', width: 13 },
  { header: 'Email', key: 'email', width: 26 },
  { header: 'College', key: 'college', width: 34 },
  { header: 'Course', key: 'course', width: 20 },
  { header: 'Department', key: 'department', width: 18 },
  { header: 'Year', key: 'year', width: 6 },
  { header: 'Year of passing', key: 'yearOfPassing', width: 10 },
  { header: 'Interested in', key: 'interestedIn', width: 24 },
  { header: 'Place', key: 'place', width: 14 },
];
const scoreColumns = [
  { header: 'Internship', key: 'internship', width: 24 },
  { header: 'Internship date', key: 'date', width: 13 },
  { header: 'Attendance', key: 'attendance', width: 11 },
  { header: 'Aptitude', key: 'aptitude', width: 9 },
  { header: 'Aptitude max', key: 'aptitudeMax', width: 9 },
  { header: 'GD', key: 'gd', width: 8 },
  { header: 'GD max', key: 'gdMax', width: 8 },
  { header: 'HR', key: 'hr', width: 8 },
  { header: 'HR max', key: 'hrMax', width: 8 },
  { header: 'Total', key: 'total', width: 8 },
  { header: 'Total max', key: 'totalMax', width: 9 },
  { header: 'Percentage', key: 'percentage', width: 10 },
  { header: 'Remarks', key: 'remarks', width: 36 },
  { header: 'Common remarks', key: 'commonRemarks', width: 36 },
];

function row(s) {
  const i = s.internship;
  const day = i?.day;
  return {
    name: s.name,
    phone: s.phone,
    email: s.email || '',
    college: s.college?.name || '',
    course: s.course,
    department: s.department || '',
    year: s.year ?? null,
    yearOfPassing: s.yearOfPassing ?? null,
    interestedIn: s.interestedIn || '',
    place: s.place || '',
    status: s.internshipStatus,
    internship: day?.title || '',
    date: dayText(day?.date),
    attendance: i?.attendance || '',
    aptitude: marks(s, 'aptitude'),
    aptitudeMax: day ? day.maxMarks.aptitude : null,
    gd: marks(s, 'gd'),
    gdMax: day ? day.maxMarks.gd : null,
    hr: marks(s, 'hr'),
    hrMax: day ? day.maxMarks.hr : null,
    total: i?.total ?? null,
    totalMax: day ? maxTotal(day) : null,
    percentage: i?.percentage ?? null,
    remarks: i?.overallRemarks || '',
    commonRemarks: day?.commonRemarks || '',
  };
}

function styleSheet(ws, titleRows) {
  const headerRow = ws.getRow(titleRows + 1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF171766' } };
  headerRow.alignment = { vertical: 'middle' };
  ws.views = [{ state: 'frozen', ySplit: titleRows + 1 }];
  ws.autoFilter = { from: { row: titleRows + 1, column: 1 }, to: { row: titleRows + 1, column: ws.columns.length } };
}

async function send(res, wb, filename) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  await wb.xlsx.write(res);
  res.end();
}

/** Sheet with a title line, then a header row and data. */
function addTable(wb, name, title, columns, rows) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns.map((c) => ({ key: c.key, width: c.width }));
  ws.addRow([title]).font = { bold: true, size: 13 };
  ws.addRow(columns.map((c) => c.header));
  rows.forEach((r) => ws.addRow(r));
  styleSheet(ws, 1);
  return ws;
}

/** Student assessment report: only the chosen fields (see reportFields.js), in their order. */
export async function studentListXlsx(res, students, filtersText, fields) {
  const wb = new ExcelJS.Workbook();
  wb.creator = env.org.name;
  addTable(
    wb,
    'Students',
    `${env.org.name} · Student assessment report · ${filtersText}`,
    fields,
    students.map((s) => Object.fromEntries(fields.map((f) => [f.key, f.get(s)])))
  );
  await send(res, wb, 'student-assessment-report.xlsx');
}

// A cell that starts with one of these could run as a formula when the CSV is opened in a spreadsheet.
const FORMULA_START = /^[=+\-@\t\r]/;
const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  let text = String(v);
  if (typeof v === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The same report as CSV, with a BOM so Excel reads names in any script correctly. */
export function studentListCsv(res, students, fields) {
  const lines = [fields.map((f) => csvCell(f.header)).join(',')];
  for (const s of students) lines.push(fields.map((f) => csvCell(f.get(s))).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="student-assessment-report.csv"');
  res.end(`\uFEFF${lines.join('\r\n')}\r\n`);
}

export async function dayResultXlsx(res, day, students, fileSlug) {
  const wb = new ExcelJS.Workbook();
  wb.creator = env.org.name;
  addTable(
    wb,
    'Result sheet',
    `${day.title} · ${env.org.venue} · Max marks: Aptitude ${day.maxMarks.aptitude}, GD ${day.maxMarks.gd}, HR ${day.maxMarks.hr}`,
    [...baseColumns, ...scoreColumns.filter((c) => !['internship', 'date'].includes(c.key))],
    students.map(row)
  );
  await send(res, wb, `result-sheet-${fileSlug}.xlsx`);
}
