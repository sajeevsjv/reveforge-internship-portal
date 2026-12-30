import mongoose from 'mongoose';
import { CallLog, CALL_STATUSES, AVAILABILITY } from '../models/CallLog.js';
import { Student, ASSIGNABLE_STATUSES } from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';
import { loadDay } from './day.controller.js';
import { seatsTaken } from '../services/participant.service.js';
import { latestCalls, callingFilter, callGroup, followUpDue, endOfToday } from '../services/call.service.js';
import { InternshipDay } from '../models/InternshipDay.js';
import { todayUtc } from './day.controller.js';

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const text = (v) => str(v).replace(/\r\n?/g, '\n').slice(0, 1000);

/** Validates a call from the request body. `partial` = only the keys present (editing). */
function callFields(body, partial = false) {
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  const set = {};
  const unset = {};
  if (!partial || has('status')) {
    if (!CALL_STATUSES.includes(str(body.status))) throw new ApiError(400, 'Choose what happened on the call');
    set.status = str(body.status);
  }
  if (!partial || has('availability') || has('status')) {
    const status = set.status ?? str(body.status);
    if (status === 'answered') {
      if (!AVAILABILITY.includes(str(body.availability))) throw new ApiError(400, 'Choose whether the student can come on this date');
      set.availability = str(body.availability);
    } else if (status) {
      unset.availability = 1;
    }
  }
  for (const k of ['remarks', 'followUpRemarks']) {
    if (!partial || has(k)) {
      const v = text(body[k]);
      if (v) set[k] = v;
      else unset[k] = 1;
    }
  }
  if (!partial || has('followUpAt')) {
    if (str(body.followUpAt)) {
      const d = new Date(str(body.followUpAt));
      if (Number.isNaN(d.getTime())) throw new ApiError(400, 'Invalid follow-up date');
      set.followUpAt = d;
    } else {
      unset.followUpAt = 1;
    }
  }
  // A final answer needs no follow-up.
  if (['available', 'not_available'].includes(set.availability) || set.status === 'wrong_number') {
    delete set.followUpAt;
    delete set.followUpRemarks;
    unset.followUpAt = 1;
    unset.followUpRemarks = 1;
  }
  return { set, unset };
}

/** POST /days/:id/calls — log a call to a student about this day. */
export async function logCall(req, res) {
  const day = await loadDay(req.params.id);
  if (day.status === 'completed') throw new ApiError(409, 'This internship day is completed.');
  const studentId = str(req.body?.student);
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student');
  const student = await Student.findById(studentId).select('name internshipStatus internship').lean();
  if (!student) throw new ApiError(404, 'Student not found');
  const onThisDay = String(student.internship?.day || '') === String(day._id);
  if (!onThisDay && !ASSIGNABLE_STATUSES.includes(student.internshipStatus)) {
    throw new ApiError(409, student.internshipStatus === 'completed'
      ? `${student.name} has already completed the internship.`
      : `${student.name} is already added to another internship day.`);
  }
  const { set } = callFields(req.body || {});
  const call = await CallLog.create({ ...set, student: student._id, day: day._id, calledBy: req.user._id });
  const summary = (await latestCalls(day._id, [student._id])).get(String(student._id));
  res.status(201).json({ call, summary });
}

/** GET /students/:id/calls — every call to the student, newest first. */
export async function studentCalls(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid student');
  const calls = await CallLog.find({ student: req.params.id })
    .sort({ createdAt: -1 })
    .populate('day', 'date title status')
    .populate('calledBy', 'name')
    .lean();
  res.json({ items: calls });
}

/** PATCH /calls/:id — correct a logged call. */
export async function updateCall(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid call');
  const call = await CallLog.findById(req.params.id);
  if (!call) throw new ApiError(404, 'Call not found');
  const body = { status: call.status, availability: call.availability, ...req.body };
  const { set, unset } = callFields(body, true);
  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  const saved = await CallLog.findByIdAndUpdate(call._id, update, { new: true, runValidators: true })
    .populate('day', 'date title status')
    .populate('calledBy', 'name')
    .lean();
  res.json(saved);
}

/** DELETE /calls/:id */
export async function deleteCall(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid call');
  const call = await CallLog.findByIdAndDelete(req.params.id);
  if (!call) throw new ApiError(404, 'Call not found');
  res.json({ ok: true });
}

/** DELETE /students/:id/calls — remove every call logged for a student. */
export async function deleteStudentCalls(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid student');
  const { deletedCount } = await CallLog.deleteMany({ student: req.params.id });
  res.json({ ok: true, deleted: deletedCount });
}

/** GET /days/:id/calls/available — students who said they can come and aren't added yet. */
export async function availableForDay(req, res) {
  const day = await loadDay(req.params.id);
  const summaries = await latestCalls(day._id);
  const ids = [...summaries].filter(([, s]) => s.status === 'answered' && s.availability === 'available').map(([id]) => id);
  const [students, taken] = await Promise.all([
    Student.find({ _id: { $in: ids }, internshipStatus: { $in: ASSIGNABLE_STATUSES } })
      .select('name phone course department internshipStatus college')
      .populate('college', 'name')
      .sort({ name: 1 })
      .lean(),
    seatsTaken(day._id),
  ]);
  const added = await Student.countDocuments({ _id: { $in: ids }, 'internship.day': day._id });
  res.json({
    items: students.map((s) => ({ ...s, call: summaries.get(String(s._id)) })),
    confirmed: ids.length,
    added,
    seatsLeft: Math.max(0, day.capacity - taken),
  });
}

// Who to call next, in order: follow-ups that are due, then "not sure", then not reached, then never called.
const PRIORITY = { followup: 0, not_sure: 1, not_reached: 2, not_called: 3 };
const QUEUE_SIZE = 8;

/**
 * GET /calls/overview?day= — the dashboard's call card for one open internship day
 * (default: the nearest upcoming one): counts per call result, seats, a "call next" queue
 * and the latest calls logged.
 */
export async function callsOverview(req, res) {
  const days = await InternshipDay.find({ status: { $ne: 'completed' }, date: { $gte: todayUtc() } })
    .sort({ date: 1 }).select('title date capacity status').lean();
  if (!days.length) return res.json({ day: null, days: [] });
  const wanted = str(req.query.day);
  const day = days.find((d) => String(d._id) === wanted) || days[0];

  const { filter, summaries, counts } = await callingFilter({}, day, '');
  const [students, taken, recentRaw] = await Promise.all([
    Student.find(filter).select('name phone course department college internshipStatus internship.day').populate('college', 'name').lean(),
    seatsTaken(day._id),
    CallLog.find({ day: day._id }).sort({ createdAt: -1 }).limit(6).populate('student', 'name').populate('calledBy', 'name').lean(),
  ]);

  const until = endOfToday();
  let availableNotAdded = 0;
  const queue = [];
  for (const s of students) {
    const call = summaries.get(String(s._id)) || null;
    const onDay = String(s.internship?.day || '') === String(day._id);
    const group = callGroup(call);
    if (group === 'available' && !onDay) availableNotAdded += 1;
    if (onDay) continue; // already added: nothing left to ask
    const key = followUpDue(call, until) ? 'followup' : group;
    if (!(key in PRIORITY)) continue;
    queue.push({ ...s, call, reason: key });
  }
  // Within a group: earliest follow-up first, then the longest since the last call, then by name.
  queue.sort((a, b) => PRIORITY[a.reason] - PRIORITY[b.reason]
    || (new Date(a.call?.followUpAt || 0) - new Date(b.call?.followUpAt || 0))
    || (new Date(a.call?.at || 0) - new Date(b.call?.at || 0))
    || a.name.localeCompare(b.name));

  res.json({
    day: { ...day, taken, seatsLeft: Math.max(0, day.capacity - taken) },
    days,
    counts,
    availableNotAdded,
    queue: queue.slice(0, QUEUE_SIZE),
    queueTotal: queue.length,
    recent: recentRaw.filter((c) => c.student).map((c) => ({
      _id: c._id, student: c.student, status: c.status, availability: c.availability || null,
      remarks: c.remarks || '', at: c.createdAt, by: c.calledBy?.name || null,
    })),
  });
}

