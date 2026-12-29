import mongoose from 'mongoose';
import { Student, STUDENT_STATUSES } from '../models/Student.js';
import { College } from '../models/College.js';
import { resolveColleges } from '../services/import.service.js';
import { ApiError } from '../utils/ApiError.js';
import { InternshipDay } from '../models/InternshipDay.js';
import { CallLog } from '../models/CallLog.js';
import { callingFilter } from '../services/call.service.js';
import {
  clean, normalizePhone, normalizeEmail, normalizeYear, normalizePassingYear,
  formatName, formatPlace, formatDepartment, escapeRegex,
} from '../utils/normalize.js';

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const isId = (v) => mongoose.isValidObjectId(v);

/** Builds a Mongo filter from query-string params (all coerced to strings to avoid operator injection). */
export function buildStudentFilter(q) {
  const filter = {};
  const search = str(q.q);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    const digits = search.replace(/\D/g, '');
    filter.$or = [{ name: rx }, { email: rx }, { place: rx }, { course: rx }, { department: rx }];
    if (digits.length >= 3) filter.$or.push({ phone: new RegExp(escapeRegex(digits)) });
  }
  if (isId(str(q.college))) filter.college = str(q.college);
  for (const f of ['course', 'department', 'interestedIn', 'place']) {
    if (str(q[f])) filter[f] = str(q[f]);
  }
  if (str(q.year) && !Number.isNaN(Number(q.year))) filter.year = Number(q.year);
  if (str(q.yearOfPassing) && !Number.isNaN(Number(q.yearOfPassing))) filter.yearOfPassing = Number(q.yearOfPassing);
  if (STUDENT_STATUSES.includes(str(q.status))) filter.internshipStatus = str(q.status);
  if (isId(str(q.day))) filter['internship.day'] = str(q.day);
  // "Missing" filters, e.g. ?missing=course lists students whose course isn't added yet.
  const missing = MISSING_FIELDS[str(q.missing)];
  if (missing) filter[missing] = { $in: [null, ''] };
  return filter;
}

export const MISSING_FIELDS = { course: 'course', interest: 'interestedIn', email: 'email' };

const SORTS = {
  name: { name: 1 },
  '-name': { name: -1 },
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  year: { year: 1, name: 1 },
  '-year': { year: -1, name: 1 },
  '-score': { 'internship.percentage': -1, name: 1 },
};

export async function listStudents(req, res) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  let filter = buildStudentFilter(req.query);
  const sort = SORTS[str(req.query.sort)] || SORTS.newest;

  // Calling mode (admin): students who can still join the chosen day, with their latest call about it.
  let calling = null;
  if (req.user?.role === 'admin' && isId(str(req.query.calling))) {
    const day = await InternshipDay.findById(str(req.query.calling)).lean();
    if (!day) throw new ApiError(404, 'Internship day not found');
    calling = { day, ...(await callingFilter(filter, day, str(req.query.call))) };
    filter = calling.filter;
  }

  const [items, total] = await Promise.all([
    Student.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('college', 'name city')
      .lean(),
    Student.countDocuments(filter),
  ]);
  if (calling) {
    for (const s of items) s.call = calling.summaries.get(String(s._id)) || null;
  }
  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) || 1, ...(calling && { callCounts: calling.counts }) });
}

/** Distinct values for filter dropdowns. */
export async function filterOptions(_req, res) {
  const [colleges, courses, departments, years, yearsOfPassing, interests, places] = await Promise.all([
    College.find().sort({ name: 1 }).select('name city').lean(),
    Student.distinct('course'),
    Student.distinct('department'),
    Student.distinct('year'),
    Student.distinct('yearOfPassing'),
    Student.distinct('interestedIn'),
    Student.distinct('place'),
  ]);
  const sorted = (arr) => arr.filter((v) => v !== null && v !== undefined && v !== '').sort((a, b) => (a > b ? 1 : -1));
  res.json({
    colleges,
    courses: sorted(courses),
    departments: sorted(departments),
    years: sorted(years),
    yearsOfPassing: sorted(yearsOfPassing),
    interests: sorted(interests),
    places: sorted(places),
    statuses: STUDENT_STATUSES,
  });
}

export async function getStudent(req, res) {
  const student = await Student.findById(req.params.id)
    .populate('college', 'name city')
    .populate('internship.day')
    .populate('attemptHistory.day', 'date title')
    .populate('internship.aptitude.evaluatedBy internship.gd.evaluatedBy internship.hr.evaluatedBy', 'name');
  if (!student) throw new ApiError(404, 'Student not found');
  res.json(student);
}

/** Normalizes editable profile fields from a request body. Only keys present in body are returned. */
function profileUpdate(body) {
  const set = {};
  const unset = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (has('name')) {
    set.name = formatName(body.name);
    if (!set.name) throw new ApiError(400, 'Name is required');
  }
  if (has('phone')) {
    set.phone = normalizePhone(body.phone);
    if (!set.phone) throw new ApiError(400, 'Enter a valid 10-digit mobile number');
  }
  if (has('email')) {
    const e = normalizeEmail(body.email);
    if (e.invalid) throw new ApiError(400, 'Invalid email');
    if (e.value) set.email = e.value;
    else unset.email = 1;
  }
  if (has('course')) {
    // Optional: some colleges send lists without courses. Blank clears it.
    const c = clean(body.course);
    if (c) set.course = c;
    else unset.course = 1;
  }
  if (has('college')) {
    if (!isId(str(body.college))) throw new ApiError(400, 'Invalid college');
    set.college = str(body.college);
  }
  const optional = {
    department: formatDepartment,
    interestedIn: clean,
    place: formatPlace,
    year: (v) => normalizeYear(v) ?? undefined,
    yearOfPassing: (v) => normalizePassingYear(v) ?? undefined,
  };
  for (const [k, fn] of Object.entries(optional)) {
    if (!has(k)) continue;
    const v = fn(body[k]);
    if (v === undefined) unset[k] = 1;
    else set[k] = v;
  }
  return { set, unset };
}

export async function createStudent(req, res) {
  const body = { ...(req.body || {}) };
  // College: pick an existing one (college id) or type a name (collegeName). A typed name is matched
  // the same way imports match colleges, so "MES College, Ponnani" won't create a duplicate.
  const collegeName = clean(body.collegeName);
  delete body.collegeName;
  if (!body.college && !collegeName) throw new ApiError(400, 'College is required');

  // Check everything first: a new college is only created once the student can be saved,
  // so a failed save never leaves an empty college behind.
  const { set } = profileUpdate(body);
  const labels = { name: 'Name', phone: 'Phone' };
  for (const f of Object.keys(labels)) {
    if (!set[f]) throw new ApiError(400, `${labels[f]} is required`);
  }
  if (set.college && !(await College.exists({ _id: set.college }))) throw new ApiError(400, 'College not found');

  const existing = await Student.findOne({ phone: set.phone }).select('name').lean();
  if (existing) {
    throw new ApiError(409, `${existing.name} is already registered with this phone number`, { existingId: String(existing._id), existingName: existing.name });
  }
  if (!set.college) {
    const { idByKey } = await resolveColleges([collegeName]);
    set.college = idByKey.values().next().value;
  }
  const student = await Student.create(set);
  await student.populate('college', 'name city');
  res.status(201).json(student);
}

export async function updateStudent(req, res) {
  const { set, unset } = profileUpdate(req.body || {});
  if (set.college && !(await College.exists({ _id: set.college }))) throw new ApiError(400, 'College not found');
  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  const student = await Student.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true })
    .populate('college', 'name city');
  if (!student) throw new ApiError(404, 'Student not found');
  res.json(student);
}

export async function deleteStudent(req, res) {
  const student = await Student.findById(req.params.id);
  if (!student) throw new ApiError(404, 'Student not found');
  // Students with an internship record need an explicit ?force=true (the page asks for confirmation first).
  const hasRecord = student.internship || student.internshipStatus !== 'eligible' || student.attemptHistory?.length;
  if (hasRecord && req.query.force !== 'true') {
    throw new ApiError(409, 'This student has an internship record. Confirm to delete it together with their attendance and marks.');
  }
  await student.deleteOne();
  await CallLog.deleteMany({ student: student._id });
  res.json({ ok: true });
}
