import mongoose from 'mongoose';
import { Student } from '../models/Student.js';
import { InternshipDay } from '../models/InternshipDay.js';
import { ApiError } from '../utils/ApiError.js';
import { findReportStudents, reportSummary, describeFilters } from '../services/report.service.js';
import { scorecardPdf, dayResultPdf, studentListPdf, fileSlug, pdfToBuffer } from '../services/pdf.service.js';
import { zipBuffers } from '../utils/zip.js';
import { studentListXlsx, studentListCsv, dayResultXlsx } from '../services/excel.service.js';
import { TABLE_FIELDS, PDF_FIELDS, fieldChoices, pickFields } from '../services/reportFields.js';

const PDF_LIMIT = 2000;
const XLSX_LIMIT = 20000;

// Call status columns and filter are for admins only.
const withCalls = (req) => ({ calls: req.user?.role === 'admin' });

export async function search(req, res) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const opts = withCalls(req);
  const [{ items, total }, summary] = await Promise.all([findReportStudents(req.query, { page, limit, ...opts }), reportSummary(req.query, opts)]);
  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) || 1, summary });
}

/** GET /reports/fields: what the report downloads can include, for the download dialog. */
export function reportFields(req, res) {
  res.json(fieldChoices(req.user?.role === 'admin'));
}

export async function searchPdf(req, res) {
  const opts = withCalls(req);
  const fields = pickFields(PDF_FIELDS, req.query.fields, opts.calls);
  const [{ items, total }, summary, filtersText] = await Promise.all([
    findReportStudents(req.query, { page: 1, limit: PDF_LIMIT, ...opts }),
    reportSummary(req.query, opts),
    describeFilters(req.query, opts),
  ]);
  studentListPdf(res, items, { filtersText, summary, total, truncated: total > items.length, fields });
}

export async function searchXlsx(req, res) {
  const opts = withCalls(req);
  const fields = pickFields(TABLE_FIELDS, req.query.fields, opts.calls);
  const [{ items }, filtersText] = await Promise.all([
    findReportStudents(req.query, { page: 1, limit: XLSX_LIMIT, ...opts }),
    describeFilters(req.query, opts),
  ]);
  await studentListXlsx(res, items, filtersText, fields);
}

export async function searchCsv(req, res) {
  const opts = withCalls(req);
  const fields = pickFields(TABLE_FIELDS, req.query.fields, opts.calls);
  const { items } = await findReportStudents(req.query, { page: 1, limit: XLSX_LIMIT, ...opts });
  studentListCsv(res, items, fields);
}

export async function studentScorecard(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid student');
  const student = await Student.findById(req.params.id)
    .populate('college', 'name')
    .populate('internship.day', 'title date maxMarks commonRemarks')
    .populate('internship.aptitude.evaluatedBy internship.gd.evaluatedBy internship.hr.evaluatedBy', 'name')
    .lean();
  if (!student) throw new ApiError(404, 'Student not found');
  // A scorecard only makes sense once the student attended and has been assessed.
  if (student.internship?.attendance !== 'present') {
    const why = student.internship?.attendance === 'absent' ? 'was absent for the internship' : 'has not attended an internship yet';
    throw new ApiError(409, `No scorecard: ${student.name} ${why}.`);
  }
  if (!['aptitude', 'gd', 'hr'].some((r) => typeof student.internship[r]?.marks === 'number')) {
    throw new ApiError(409, `No scorecard yet: marks have not been entered for ${student.name}.`);
  }
  scorecardPdf(res, student);
}

async function loadDayWithStudents(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid internship day');
  const day = await InternshipDay.findById(id).populate('evaluators', 'name').lean();
  if (!day) throw new ApiError(404, 'Internship day not found');
  const students = await Student.find({ 'internship.day': day._id })
    .populate('college', 'name')
    .populate('internship.day', 'title date maxMarks commonRemarks')
    .lean();
  // Highest score first; students without a full score after, by name.
  students.sort((a, b) => (b.internship.percentage ?? -1) - (a.internship.percentage ?? -1) || a.name.localeCompare(b.name));
  return { day, students };
}

export async function dayPdf(req, res) {
  const { day, students } = await loadDayWithStudents(req.params.id);
  const count = (fn) => students.filter(fn).length;
  const present = students.filter((s) => s.internship.attendance === 'present');
  const avg = (vals) => {
    const v = vals.filter((x) => typeof x === 'number');
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  };
  const summary = {
    total: students.length,
    present: present.length,
    absent: count((s) => s.internship.attendance === 'absent'),
    scored: count((s) => typeof s.internship.percentage === 'number'),
    avgPercentage: avg(present.map((s) => s.internship.percentage)),
    avgAptitude: avg(present.map((s) => s.internship.aptitude?.marks)),
    avgGd: avg(present.map((s) => s.internship.gd?.marks)),
    avgHr: avg(present.map((s) => s.internship.hr?.marks)),
  };
  dayResultPdf(res, day, students, summary);
}

export async function dayXlsx(req, res) {
  const { day, students } = await loadDayWithStudents(req.params.id);
  await dayResultXlsx(res, day, students, fileSlug(day.title));
}

const ROUND_KEYS = ['aptitude', 'gd', 'hr'];

/**
 * GET /reports/day/:id/scorecards.zip : one scorecard PDF per student who attended and has marks,
 * the same scorecard as each student's own download.
 */
export async function dayScorecardsZip(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid internship day');
  const day = await InternshipDay.findById(req.params.id).select('title date').lean();
  if (!day) throw new ApiError(404, 'Internship day not found');

  const students = await Student.find({
    'internship.day': day._id,
    'internship.attendance': 'present',
    $or: ROUND_KEYS.map((r) => ({ [`internship.${r}.marks`]: { $type: 'number' } })),
  })
    .sort({ name: 1 })
    .populate('college', 'name')
    .populate('internship.day', 'title date maxMarks commonRemarks')
    .populate('internship.aptitude.evaluatedBy internship.gd.evaluatedBy internship.hr.evaluatedBy', 'name')
    .lean();
  if (!students.length) {
    throw new ApiError(409, 'No scorecards yet: no student on this day is marked present with marks entered.');
  }

  const files = [];
  const width = String(students.length).length;
  for (const [i, s] of students.entries()) {
    // Numbered by name; the phone's last digits tell apart students with the same name.
    const name = `${String(i + 1).padStart(width, '0')}-${fileSlug(s.name)}-${String(s.phone).slice(-4)}.pdf`;
    files.push({ name, data: await pdfToBuffer((sink) => scorecardPdf(sink, s)) });
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="scorecards-${fileSlug(day.title)}.zip"`);
  res.end(zipBuffers(files));
}
