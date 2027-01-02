import mongoose from 'mongoose';
import { InternshipDay } from '../models/InternshipDay.js';
import { Student, ASSIGNABLE_STATUSES } from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';
import { clean } from '../utils/normalize.js';
import { env } from '../config/env.js';
import { buildStudentFilter } from './student.controller.js';
import { seatsTaken, addToDay } from '../services/participant.service.js';
import { previewAssign, commitAssign } from '../services/assign.service.js';
import { User } from '../models/User.js';
import { CallLog } from '../models/CallLog.js';
import { ROUNDS, computeScores } from '../utils/scoring.js';
import { aiEnabled, generateRemarks, fitRemarks } from '../services/ai.service.js';
import { dayWarnings } from '../services/warnings.service.js';

const { ObjectId } = mongoose.Types;
const str = (v) => (v === undefined || v === null ? '' : String(v).trim());

/** "2026-12-18" -> Date at UTC midnight (dates are calendar days, not moments). */
function parseDay(v) {
  const s = str(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new ApiError(400, 'Date must be in YYYY-MM-DD format');
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new ApiError(400, 'Invalid date');
  return d;
}

/**
 * Today's date in India (internship days are stored as that date at 00:00 UTC).
 * Uses IST, not the server's clock: the host runs on UTC, which is still "yesterday" until 5:30 am IST.
 */
const IST_OFFSET_MS = 330 * 60 * 1000;
export const todayUtc = () => {
  const n = new Date(Date.now() + IST_OFFSET_MS);
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
};

export async function loadDay(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid internship day');
  const day = await InternshipDay.findById(id);
  if (!day) throw new ApiError(404, 'Internship day not found');
  return day;
}

/** Admins can evaluate every day; evaluators only the days they are assigned to. */
export const canEvaluate = (user, day) =>
  user.role === 'admin' || (day.evaluators || []).some((e) => String(e._id || e) === String(user._id));

const assertNotCompleted = (day) => {
  if (day.status === 'completed') throw new ApiError(409, 'This internship day is completed. Reopen it to make changes.');
};

/** Participant counts for a list of day ids. */
export async function countsFor(dayIds) {
  const rows = await Student.aggregate([
    { $match: { 'internship.day': { $in: dayIds } } },
    {
      $group: {
        _id: '$internship.day',
        total: { $sum: 1 },
        present: { $sum: { $cond: [{ $eq: ['$internship.attendance', 'present'] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ['$internship.attendance', 'absent'] }, 1, 0] } },
        scored: { $sum: { $cond: [{ $isNumber: '$internship.percentage' }, 1, 0] } }, // all three marks in
        avgPercentage: { $avg: '$internship.percentage' },
      },
    },
  ]);
  const map = new Map(rows.map((r) => [String(r._id), r]));
  return (id) => {
    const r = map.get(String(id)) || { total: 0, present: 0, absent: 0, scored: 0, avgPercentage: null };
    const { _id, ...counts } = r;
    return {
      ...counts,
      pending: counts.total - counts.present - counts.absent, // attendance not marked yet
      marksPending: counts.present - counts.scored, // present, but not all three marks entered
      avgPercentage: counts.avgPercentage == null ? null : Math.round(counts.avgPercentage * 10) / 10,
    };
  };
}

const hasMarks = (dayId) =>
  Student.exists({
    'internship.day': dayId,
    $or: [
      { 'internship.aptitude.marks': { $exists: true } },
      { 'internship.gd.marks': { $exists: true } },
      { 'internship.hr.marks': { $exists: true } },
    ],
  });

// ---------------------------------------------------------------- days

export async function listDays(req, res) {
  const filter = {};
  const when = str(req.query.when);
  if (when === 'upcoming') filter.date = { $gte: todayUtc() };
  if (when === 'past') filter.date = { $lt: todayUtc() };
  if (['planned', 'ongoing', 'completed'].includes(str(req.query.status))) filter.status = str(req.query.status);

  const days = await InternshipDay.find(filter).sort({ date: when === 'upcoming' ? 1 : -1 }).lean();
  const counts = await countsFor(days.map((d) => d._id));
  res.json({ venue: env.org.venue, items: days.map((d) => ({ ...d, counts: counts(d._id) })) });
}

export async function getDay(req, res) {
  const day = await loadDay(req.params.id);
  const counts = await countsFor([day._id]);
  const canEdit = canEvaluate(req.user, day);
  await day.populate('evaluators', 'name email active');
  res.json({
    ...day.toJSON(),
    counts: counts(day._id),
    venue: env.org.venue,
    marksEntered: Boolean(await hasMarks(day._id)),
    canEvaluate: canEdit,
    aiRemarks: aiEnabled(),
  });
}

/** Warning cards for the day page and the scorecard download. */
export async function getDayWarnings(req, res) {
  const day = await loadDay(req.params.id);
  res.json(await dayWarnings(day, { admin: req.user.role === 'admin' }));
}

function readMaxMarks(body, current = {}) {
  const out = {};
  for (const k of ['aptitude', 'gd', 'hr']) {
    const v = body?.maxMarks?.[k] ?? current[k];
    if (v === undefined) continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 1 || n > 1000) throw new ApiError(400, `Max marks for ${k} must be between 1 and 1000`);
    out[k] = n;
  }
  return out;
}

async function readEvaluators(list) {
  const ids = [...new Set((Array.isArray(list) ? list : []).map(String))].filter((id) => mongoose.isValidObjectId(id));
  // Deactivated evaluators can't log in, so keeping them on an old day is harmless.
  const found = await User.countDocuments({ _id: { $in: ids }, role: 'evaluator' });
  if (found !== ids.length) throw new ApiError(400, 'Choose evaluator accounts only');
  return ids;
}

export async function createDay(req, res) {
  const b = req.body || {};
  const capacity = Number(b.capacity);
  if (!Number.isInteger(capacity) || capacity < 1) throw new ApiError(400, 'Capacity must be a whole number of at least 1');
  const day = await InternshipDay.create({
    date: parseDay(b.date),
    capacity,
    maxMarks: readMaxMarks(b),
    notes: clean(b.notes),
    evaluators: await readEvaluators(b.evaluators),
    createdBy: req.user._id,
  }).catch((err) => {
    if (err?.code === 11000) throw new ApiError(409, 'An internship day already exists on this date');
    throw err;
  });
  res.status(201).json(day);
}

export async function updateDay(req, res) {
  const day = await loadDay(req.params.id);
  const b = req.body || {};
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);

  if (day.status === 'completed' && Object.keys(b).some((k) => k !== 'notes')) {
    throw new ApiError(409, 'Only notes can be edited on a completed day. Reopen it to change other details.');
  }
  if (has('date')) day.date = parseDay(b.date);
  if (has('notes')) day.notes = clean(b.notes);
  if (has('evaluators')) day.evaluators = await readEvaluators(b.evaluators);
  if (has('capacity')) {
    const capacity = Number(b.capacity);
    if (!Number.isInteger(capacity) || capacity < 1) throw new ApiError(400, 'Capacity must be a whole number of at least 1');
    const taken = await seatsTaken(day._id);
    if (capacity < taken) throw new ApiError(400, `${taken} students are already assigned. Capacity cannot be less than that.`);
    day.capacity = capacity;
  }
  let maxMarksChanged = false;
  if (has('maxMarks')) {
    const next = readMaxMarks(b, day.maxMarks?.toObject?.() || day.maxMarks);
    maxMarksChanged = ROUNDS.some((r) => next[r] !== undefined && next[r] !== day.maxMarks[r]);
    if (maxMarksChanged) {
      // Marks already given must still fit under the new maximum.
      const tooHigh = [];
      for (const r of ROUNDS) {
        if (next[r] === undefined) continue;
        const n = await Student.countDocuments({ 'internship.day': day._id, [`internship.${r}.marks`]: { $gt: next[r] } });
        if (n) tooHigh.push(`${n} student${n > 1 ? 's have' : ' has'} ${ROUND_NAMES[r]} marks above ${next[r]}`);
      }
      if (tooHigh.length) {
        throw new ApiError(409, `Can't lower the max marks: ${tooHigh.join('; ')}. Correct those marks first, or choose a higher maximum.`);
      }
      day.maxMarks = next;
    }
  }
  await day.save().catch((err) => {
    if (err?.code === 11000) throw new ApiError(409, 'An internship day already exists on this date');
    throw err;
  });
  const rescored = maxMarksChanged ? await rescoreDay(day) : 0;
  res.json({ ...day.toJSON(), rescored });
}

const ROUND_NAMES = { aptitude: 'Aptitude', gd: 'GD', hr: 'HR' };

/** Recomputes total and percentage for every student of the day (after max marks change). */
async function rescoreDay(day) {
  const students = await Student.find({ 'internship.day': day._id }).select('internship').lean();
  const ops = [];
  for (const s of students) {
    if (!ROUNDS.some((r) => typeof s.internship?.[r]?.marks === 'number')) continue;
    const scores = computeScores(s.internship, day);
    const set = {};
    const unset = {};
    for (const [k, v] of Object.entries(scores)) {
      if (v === undefined) unset[`internship.${k}`] = 1;
      else set[`internship.${k}`] = v;
    }
    const update = {};
    if (Object.keys(set).length) update.$set = set;
    if (Object.keys(unset).length) update.$unset = unset;
    ops.push({ updateOne: { filter: { _id: s._id, 'internship.day': day._id }, update } });
  }
  if (!ops.length) return 0;
  await Student.bulkWrite(ops, { ordered: false });
  return ops.length;
}

export async function setDayStatus(req, res) {
  const day = await loadDay(req.params.id);
  const status = str(req.body?.status);
  if (!['planned', 'ongoing', 'completed'].includes(status)) throw new ApiError(400, 'Invalid status');

  if (status === 'completed') {
    const pendingFilter = { 'internship.day': day._id, 'internship.attendance': 'pending' };
    const pending = await Student.countDocuments(pendingFilter);
    if (pending && !req.body?.markPendingAbsent) {
      throw new ApiError(409, `${pending} student(s) have no attendance marked yet.`, { pending });
    }
    const missingMarks = await Student.countDocuments({
      'internship.day': day._id,
      'internship.attendance': 'present',
      $or: ROUNDS.map((r) => ({ [`internship.${r}.marks`]: { $exists: false } })),
    });
    if (missingMarks && !req.body?.allowMissingMarks) {
      throw new ApiError(409, `${missingMarks} present student(s) don't have all marks entered yet.`, { missingMarks });
    }
    if (pending) {
      await Student.updateMany(pendingFilter, { $set: { 'internship.attendance': 'absent', internshipStatus: 'absent' } });
    }
  }
  day.status = status;
  await day.save();
  res.json(day);
}

/**
 * Deletes an internship that has not taken place. Assigned students are released back to
 * their previous status. Blocked once it is completed or any attendance / marks exist.
 */
export async function deleteDay(req, res) {
  const day = await loadDay(req.params.id);
  if (day.status === 'completed') {
    throw new ApiError(409, "A completed internship can't be deleted: its attendance and marks are part of the students' records.");
  }
  const participants = await Student.find({ 'internship.day': day._id });
  const attended = participants.filter((s) => s.internship.attendance !== 'pending' || studentHasMarks(s)).length;
  if (attended) {
    throw new ApiError(409, `Attendance is already marked for ${attended} student(s), so this internship can't be deleted. If it didn't take place, set their attendance back to pending first.`);
  }
  for (const s of participants) {
    releaseStudent(s);
    await s.save();
  }
  // Students who were absent here and later assigned elsewhere: drop it from their history.
  await Student.updateMany({ 'attemptHistory.day': day._id }, { $pull: { attemptHistory: { day: day._id } } });
  await day.deleteOne();
  await CallLog.deleteMany({ day: day._id });
  res.json({ ok: true, released: participants.length });
}

// ---------------------------------------------------------------- participants

export async function listParticipants(req, res) {
  const day = await loadDay(req.params.id);
  const items = await Student.find({ 'internship.day': day._id })
    .sort({ name: 1 })
    .populate('college', 'name')
    .lean();
  res.json({ items });
}

/** Students that can be added to this day, using the normal student filters. */
function candidateFilter(day, query) {
  const filter = buildStudentFilter({ ...query, status: undefined, day: undefined });
  const status = str(query.status);
  filter.internshipStatus = ASSIGNABLE_STATUSES.includes(status) ? status : { $in: ASSIGNABLE_STATUSES };
  filter['internship.day'] = { $ne: day._id };
  return filter;
}

export async function listCandidates(req, res) {
  const day = await loadDay(req.params.id);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const filter = candidateFilter(day, req.query);
  const [items, total] = await Promise.all([
    Student.find(filter)
      .sort({ internshipStatus: -1, createdAt: 1, _id: 1 }) // never-called (eligible) students first, oldest leads first
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('college', 'name')
      .lean(),
    Student.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) || 1 });
}

/** Picks N candidate ids at random, optionally capping how many come from one college. */
export async function pickCandidates(req, res) {
  const day = await loadDay(req.params.id);
  const count = Math.max(1, Math.min(500, parseInt(req.query.count, 10) || 0));
  const perCollege = parseInt(req.query.perCollege, 10) || 0;
  const all = await Student.find(candidateFilter(day, req.query)).select('_id college').lean();

  for (let i = all.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  const perCollegeCount = new Map();
  const ids = [];
  for (const s of all) {
    if (ids.length >= count) break;
    const key = String(s.college);
    const n = perCollegeCount.get(key) || 0;
    if (perCollege > 0 && n >= perCollege) continue;
    perCollegeCount.set(key, n + 1);
    ids.push(s._id);
  }
  res.json({ ids, matched: all.length });
}

export async function addStudents(req, res) {
  const day = await loadDay(req.params.id);
  const ids = (Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).map(String).filter((id) => mongoose.isValidObjectId(id));
  res.json(await addToDay(day, ids, req.user._id));
}

async function loadParticipant(day, studentId) {
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student');
  const student = await Student.findOne({ _id: studentId, 'internship.day': day._id });
  if (!student) throw new ApiError(404, 'This student is not on this internship day');
  return student;
}

const studentHasMarks = (s) => ['aptitude', 'gd', 'hr'].some((r) => s.internship?.[r]?.marks !== undefined && s.internship?.[r]?.marks !== null);

/** Takes a student off the day (before attendance). Restores the student's previous state. */
export async function removeParticipant(req, res) {
  const day = await loadDay(req.params.id);
  assertNotCompleted(day);
  const s = await loadParticipant(day, req.params.studentId);
  const force = String(req.query.force) === 'true';
  if (!force && (s.internship.attendance === 'present' || studentHasMarks(s))) {
    throw new ApiError(409, `${s.name} already has attendance or marks on this day. Confirm to remove them anyway.`);
  }
  releaseStudent(s);
  await s.save();
  res.json({ ok: true });
}

/** Puts a student back to how they were before being assigned to this day (does not save). */
function releaseStudent(s) {
  const previous = s.attemptHistory.at(-1);
  if (previous) {
    s.attemptHistory.pop();
    s.internshipStatus = 'absent';
    s.internship = { day: previous.day, assignedAt: previous.assignedAt, attendance: 'absent' };
  } else {
    s.internshipStatus = 'eligible';
    s.internship = null;
  }
}

const ATTENDANCE_STATUS = { present: 'completed', absent: 'absent', pending: 'assigned' };

/** Body: { updates: [{ studentId, attendance: 'present' | 'absent' | 'pending' }] } */
export async function markAttendance(req, res) {
  const day = await loadDay(req.params.id);
  if (!canEvaluate(req.user, day)) throw new ApiError(403, 'You are not an evaluator for this internship day');
  assertNotCompleted(day);
  if (day.date > todayUtc()) throw new ApiError(409, 'Attendance can be marked on or after the internship date.');

  const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
  if (!updates.length) throw new ApiError(400, 'No attendance updates sent');

  const ops = [];
  for (const u of updates) {
    const attendance = str(u?.attendance);
    if (!mongoose.isValidObjectId(str(u?.studentId)) || !ATTENDANCE_STATUS[attendance]) {
      throw new ApiError(400, 'Each update needs a valid studentId and attendance (present, absent or pending)');
    }
    const filter = { _id: new ObjectId(str(u.studentId)), 'internship.day': day._id };
    if (attendance !== 'present') {
      // Don't silently discard marks: someone who has marks must stay "present".
      for (const r of ['aptitude', 'gd', 'hr']) filter[`internship.${r}.marks`] = { $exists: false };
    }
    ops.push({ updateOne: { filter, update: { $set: { 'internship.attendance': attendance, internshipStatus: ATTENDANCE_STATUS[attendance] } } } });
  }

  const r = await Student.bulkWrite(ops, { ordered: false });
  res.json({ updated: r.modifiedCount, skipped: ops.length - r.modifiedCount });
}

// ---------------------------------------------------------------- export

const csvCell = (v) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function exportParticipants(req, res) {
  const day = await loadDay(req.params.id);
  const students = await Student.find({ 'internship.day': day._id }).sort({ name: 1 }).populate('college', 'name').lean();
  const dateStr = day.date.toISOString().slice(0, 10);
  const header = ['Name', 'Phone', 'Email', 'College', 'Course', 'Department', 'Year', 'Interested in', 'Place', 'Attendance'];
  const lines = students.map((s) =>
    [s.name, s.phone, s.email, s.college?.name, s.course, s.department, s.year, s.interestedIn, s.place, s.internship.attendance]
      .map(csvCell)
      .join(',')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="internship-${dateStr}-participants.csv"`);
  res.send(`﻿${[header.join(','), ...lines].join('\n')}\n`);
}

// ---------------------------------------------------------------- assign from Excel / CSV

const requireUpload = (req) => {
  if (!req.file) throw new ApiError(400, 'Please choose a CSV or Excel (.xlsx) file');
  return req.file;
};

export async function previewAssignFile(req, res) {
  const day = await loadDay(req.params.id);
  const file = requireUpload(req);
  res.json(await previewAssign(day, file.buffer, file.originalname));
}

export async function assignFromFile(req, res) {
  const day = await loadDay(req.params.id);
  const file = requireUpload(req);
  const createMissing = String(req.body?.createMissing) === 'true';
  res.json(await commitAssign(day, file.buffer, file.originalname, { createMissing, userId: req.user._id }));
}

// ---------------------------------------------------------------- marks

/**
 * POST /days/:id/ai-remarks  { items: [{ studentId, aptitude, gd, hr }] }
 * Suggests remarks from the marks (the sheet may send marks not saved yet). Nothing is saved:
 * the evaluator reviews the text in the sheet and saves it like any other remarks.
 */
export async function suggestRemarks(req, res) {
  const day = await loadDay(req.params.id);
  if (!canEvaluate(req.user, day)) throw new ApiError(403, 'You are not an evaluator for this internship day');
  assertNotCompleted(day);
  const raw = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!raw.length) throw new ApiError(400, 'No students to write remarks for');
  if (raw.length > 30) throw new ApiError(400, 'At most 30 students at a time');

  const ids = raw.map((r) => str(r?.studentId)).filter((id) => mongoose.isValidObjectId(id));
  const found = await Student.find({ _id: { $in: ids }, 'internship.day': day._id }).select('course department interestedIn').lean();
  const byId = new Map(found.map((s) => [String(s._id), s]));
  const items = [];
  for (const r of raw) {
    const id = str(r?.studentId);
    const st = byId.get(id);
    if (!st) continue;
    const marks = {};
    for (const k of ROUNDS) {
      const n = r?.[k] === '' || r?.[k] === null || r?.[k] === undefined ? NaN : Number(r[k]);
      marks[k] = Number.isFinite(n) && n >= 0 && n <= day.maxMarks[k] ? n : null;
    }
    const course = [st.course, st.department].filter(Boolean).join(', ');
    if (ROUNDS.some((k) => marks[k] !== null)) items.push({ id, marks, course, interest: st.interestedIn });
  }
  if (!items.length) throw new ApiError(400, 'Enter marks first: remarks are written from the marks.');

  // One AI request per 15 students: the key's quota counts requests, not students.
  const groups = [];
  for (let i = 0; i < items.length; i += 15) groups.push(items.slice(i, i + 15));
  const results = await Promise.all(groups.map((g) => generateRemarks(g, day.maxMarks, { commonRemarks: day.commonRemarks })));
  const remarks = {};
  for (const batch of results) for (const [id, text] of batch) remarks[id] = text;
  res.json({ remarks, missing: items.filter((it) => !remarks[it.id]).length });
}

/** Body: { commonRemarks } — remarks for every student of the day (admin or assigned evaluator). */
export async function saveCommonRemarks(req, res) {
  const day = await loadDay(req.params.id);
  if (!canEvaluate(req.user, day)) throw new ApiError(403, 'You are not an evaluator for this internship day');
  assertNotCompleted(day);
  const text = clean(req.body?.commonRemarks);
  if (text && text.length > 1000) throw new ApiError(400, 'Common remarks can be at most 1000 characters');
  day.commonRemarks = text || undefined;
  await day.save();
  res.json({ commonRemarks: day.commonRemarks || '' });
}

/**
 * Body: { entries: [{ studentId, aptitude?, gd?, hr?, overallRemarks? }] }
 * A number sets marks, null / '' clears them. Only students marked present can get marks.
 * The whole batch is rejected if any value is invalid, so the grid can show the problems.
 */
export async function saveMarks(req, res) {
  const day = await loadDay(req.params.id);
  if (!canEvaluate(req.user, day)) throw new ApiError(403, 'You are not an evaluator for this internship day');
  assertNotCompleted(day);

  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!entries.length) throw new ApiError(400, 'No marks to save');

  const ids = entries.map((e) => str(e?.studentId)).filter((id) => mongoose.isValidObjectId(id));
  const students = await Student.find({ _id: { $in: ids }, 'internship.day': day._id }).select('name internship').lean();
  const byId = new Map(students.map((s) => [String(s._id), s]));

  const problems = [];
  const ops = [];
  const now = new Date();

  for (const e of entries) {
    const id = str(e?.studentId);
    const s = byId.get(id);
    if (!s) {
      problems.push({ studentId: id, message: 'Student is not on this internship day' });
      continue;
    }
    if (s.internship.attendance !== 'present') {
      problems.push({ studentId: id, message: `${s.name} is not marked present` });
      continue;
    }
    const has = (k) => Object.prototype.hasOwnProperty.call(e, k);
    const next = { ...s.internship };
    const set = {};
    const unset = {};

    for (const r of ROUNDS) {
      if (!has(r)) continue;
      const raw = e[r];
      const old = s.internship[r]?.marks;
      if (raw === null || raw === '' || raw === undefined) {
        if (old !== undefined && old !== null) unset[`internship.${r}`] = 1;
        next[r] = undefined;
        continue;
      }
      const n = Number(raw);
      const max = day.maxMarks[r];
      if (!Number.isFinite(n) || n < 0 || n > max) {
        problems.push({ studentId: id, field: r, message: `${s.name}: ${r.toUpperCase()} must be between 0 and ${max}` });
        continue;
      }
      if (Math.round(n * 100) !== n * 100) {
        problems.push({ studentId: id, field: r, message: `${s.name}: use at most 2 decimal places` });
        continue;
      }
      next[r] = { marks: n };
      if (n !== old) set[`internship.${r}`] = { marks: n, evaluatedBy: req.user._id, evaluatedAt: now };
    }
    if (has('overallRemarks')) {
      const remarks = fitRemarks(e.overallRemarks); // keeps paragraph breaks; never ends mid-sentence
      if (remarks) set['internship.overallRemarks'] = remarks;
      else unset['internship.overallRemarks'] = 1;
    }

    const scores = computeScores(next, day);
    for (const [k, v] of Object.entries(scores)) {
      if (v === undefined) unset[`internship.${k}`] = 1;
      else set[`internship.${k}`] = v;
    }
    const update = {};
    if (Object.keys(set).length) update.$set = set;
    if (Object.keys(unset).length) update.$unset = unset;
    ops.push({ updateOne: { filter: { _id: s._id, 'internship.day': day._id, 'internship.attendance': 'present' }, update } });
  }

  if (problems.length) throw new ApiError(400, problems[0].message, { problems });
  const result = ops.length ? await Student.bulkWrite(ops, { ordered: false }) : { modifiedCount: 0 };
  res.json({ saved: result.modifiedCount });
}
