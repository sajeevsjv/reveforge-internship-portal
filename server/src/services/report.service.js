import mongoose from 'mongoose';
import { Student } from '../models/Student.js';
import { InternshipDay } from '../models/InternshipDay.js';
import { College } from '../models/College.js';
import { buildStudentFilter } from '../controllers/student.controller.js';
import { ROUNDS } from '../utils/scoring.js';
import { callStatusCondition, latestCallsAnyDay, CALL_GROUP_TEXT } from './call.service.js';

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v) => {
  const s = str(v);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const dateOnly = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? new Date(`${str(v)}T00:00:00.000Z`) : null);

/**
 * Report filter = normal student filters + internship / score filters:
 *   day, from, to (internship date range), assessed=true,
 *   minPercentage, maxPercentage, minAptitude, minGd, minHr
 */
export async function buildReportFilter(q, { calls = false } = {}) {
  const filter = buildStudentFilter({ ...q, day: undefined });
  // The summary and sorting run as aggregations, which (unlike find) don't turn id text into ObjectIds.
  if (typeof filter.college === 'string') filter.college = new mongoose.Types.ObjectId(filter.college);
  const and = [];

  const from = dateOnly(q.from);
  const to = dateOnly(q.to);
  if (mongoose.isValidObjectId(str(q.day))) {
    and.push({ 'internship.day': new mongoose.Types.ObjectId(str(q.day)) });
  } else if (from || to) {
    const range = {};
    if (from) range.$gte = from;
    if (to) range.$lte = to;
    const days = await InternshipDay.find({ date: range }).select('_id').lean();
    and.push({ 'internship.day': { $in: days.map((d) => d._id) } });
  }

  if (str(q.assessed) === 'true') and.push({ 'internship.percentage': { $type: 'number' } });

  const pct = {};
  if (num(q.minPercentage) !== null) pct.$gte = num(q.minPercentage);
  if (num(q.maxPercentage) !== null) pct.$lte = num(q.maxPercentage);
  if (Object.keys(pct).length) and.push({ 'internship.percentage': pct });

  const roundParam = { aptitude: 'minAptitude', gd: 'minGd', hr: 'minHr' };
  for (const r of ROUNDS) {
    const min = num(q[roundParam[r]]);
    if (min !== null) and.push({ [`internship.${r}.marks`]: { $gte: min } });
  }

  // Latest call result (admins only: call logs are admin data).
  if (calls && str(q.callStatus)) {
    const cond = await callStatusCondition(str(q.callStatus));
    if (cond) and.push(cond);
  }

  if (and.length) filter.$and = [...(filter.$and || []), ...and];
  return filter;
}

/**
 * Report sorts. Students without the sorted value (no score yet, no internship) always come last,
 * also when sorting lowest first. "Latest internship" sorts by the internship's date.
 */
const has = (path) => ({ $cond: [{ $isNumber: `$${path}` }, 0, 1] });
const SORTS = {
  name: { keys: { name: 1 } },
  '-percentage': { missing: has('internship.percentage'), keys: { 'internship.percentage': -1, name: 1 } },
  percentage: { missing: has('internship.percentage'), keys: { 'internship.percentage': 1, name: 1 } },
  '-aptitude': { missing: has('internship.aptitude.marks'), keys: { 'internship.aptitude.marks': -1, name: 1 } },
  '-gd': { missing: has('internship.gd.marks'), keys: { 'internship.gd.marks': -1, name: 1 } },
  '-hr': { missing: has('internship.hr.marks'), keys: { 'internship.hr.marks': -1, name: 1 } },
  '-date': { byDayDate: true, keys: { _dayDate: -1, name: 1 } },
};
// Names sort the same in any letter case.
const COLLATION = { locale: 'en', strength: 2 };

export async function findReportStudents(q, { page = 1, limit = 25, calls = false } = {}) {
  const filter = await buildReportFilter(q, { calls });
  const sort = SORTS[str(q.sort)] || SORTS['-percentage'];

  const pipeline = [{ $match: filter }];
  if (sort.byDayDate) {
    pipeline.push(
      { $lookup: { from: InternshipDay.collection.name, localField: 'internship.day', foreignField: '_id', as: '_day', pipeline: [{ $project: { date: 1 } }] } },
      { $addFields: { _dayDate: { $first: '$_day.date' } } },
      { $addFields: { _missing: { $cond: [{ $ifNull: ['$_dayDate', false] }, 0, 1] } } }
    );
  } else if (sort.missing) {
    pipeline.push({ $addFields: { _missing: sort.missing } });
  }
  pipeline.push(
    { $sort: { ...(sort.missing || sort.byDayDate ? { _missing: 1 } : {}), ...sort.keys, _id: 1 } },
    { $skip: (page - 1) * limit },
    { $limit: limit },
    { $project: { _id: 1 } }
  );

  const [ordered, total] = await Promise.all([
    Student.aggregate(pipeline).collation(COLLATION).allowDiskUse(true),
    Student.countDocuments(filter),
  ]);
  const ids = ordered.map((r) => r._id);
  const docs = await Student.find({ _id: { $in: ids } })
    .populate('college', 'name')
    .populate('internship.day', 'title date maxMarks commonRemarks')
    .lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const items = ids.map((id) => byId.get(String(id))).filter(Boolean);

  if (calls && items.length) {
    const latest = await latestCallsAnyDay(items.map((s) => s._id));
    for (const s of items) s.call = latest.get(String(s._id)) || null;
  }
  return { items, total };
}

/** Summary over everything matching the filter (not just one page). */
export async function reportSummary(q, { calls = false } = {}) {
  const filter = await buildReportFilter(q, { calls });
  const [row] = await Student.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        students: { $sum: 1 },
        assessed: { $sum: { $cond: [{ $isNumber: '$internship.percentage' }, 1, 0] } },
        avgPercentage: { $avg: '$internship.percentage' },
        maxPercentage: { $max: '$internship.percentage' },
        minPercentage: { $min: '$internship.percentage' },
        avgAptitude: { $avg: '$internship.aptitude.marks' },
        avgGd: { $avg: '$internship.gd.marks' },
        avgHr: { $avg: '$internship.hr.marks' },
      },
    },
  ]);
  const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  if (!row) return { students: 0, assessed: 0, avgPercentage: null, maxPercentage: null, minPercentage: null, avgAptitude: null, avgGd: null, avgHr: null };
  const { _id, ...rest } = row;
  return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, typeof v === 'number' ? round1(v) : v]));
}

/** Human-readable description of the active filters, for PDF / Excel headers. */
export async function describeFilters(q, { calls = false } = {}) {
  const parts = [];
  if (str(q.q)) parts.push(`Search "${str(q.q)}"`);
  if (mongoose.isValidObjectId(str(q.college))) {
    const c = await College.findById(str(q.college)).select('name').lean();
    if (c) parts.push(`College: ${c.name}`);
  }
  const labels = {
    course: 'Course', department: 'Department', year: 'Year', yearOfPassing: 'Year of passing',
    interestedIn: 'Interested in', place: 'Place', status: 'Status',
  };
  for (const [k, label] of Object.entries(labels)) if (str(q[k])) parts.push(`${label}: ${str(q[k])}`);
  if (mongoose.isValidObjectId(str(q.day))) {
    const d = await InternshipDay.findById(str(q.day)).select('title').lean();
    if (d) parts.push(d.title);
  } else {
    if (dateOnly(q.from)) parts.push(`From ${str(q.from)}`);
    if (dateOnly(q.to)) parts.push(`To ${str(q.to)}`);
  }
  if (str(q.assessed) === 'true') parts.push('Assessed only');
  if (num(q.minPercentage) !== null) parts.push(`Score >= ${num(q.minPercentage)}%`);
  if (num(q.maxPercentage) !== null) parts.push(`Score <= ${num(q.maxPercentage)}%`);
  if (num(q.minAptitude) !== null) parts.push(`Aptitude >= ${num(q.minAptitude)}`);
  if (num(q.minGd) !== null) parts.push(`GD >= ${num(q.minGd)}`);
  if (num(q.minHr) !== null) parts.push(`HR >= ${num(q.minHr)}`);
  if (calls && CALL_GROUP_TEXT[str(q.callStatus)]) parts.push(`Last call: ${CALL_GROUP_TEXT[str(q.callStatus)]}`);
  return parts.length ? parts.join(' · ') : 'All students';
}
