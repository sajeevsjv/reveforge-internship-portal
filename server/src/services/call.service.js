import mongoose from 'mongoose';
import { CallLog } from '../models/CallLog.js';
import { Student, ASSIGNABLE_STATUSES } from '../models/Student.js';

const { ObjectId } = mongoose.Types;

// Kerala time: "due today" means before midnight in India, not in UTC.
const TZ_OFFSET_MIN = 330;
export function endOfToday() {
  const local = new Date(Date.now() + TZ_OFFSET_MIN * 60_000);
  local.setUTCHours(23, 59, 59, 999);
  return new Date(local.getTime() - TZ_OFFSET_MIN * 60_000);
}

/** The latest call to each student for a day, with the number of calls. Map(studentId -> summary). */
export async function latestCalls(dayId, studentIds) {
  const match = { day: new ObjectId(String(dayId)) };
  if (studentIds) match.student = { $in: studentIds.map((id) => new ObjectId(String(id))) };
  const rows = await CallLog.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$student', last: { $first: '$$ROOT' }, attempts: { $sum: 1 } } },
    { $lookup: { from: 'users', localField: 'last.calledBy', foreignField: '_id', as: 'by', pipeline: [{ $project: { name: 1 } }] } },
  ]);
  const map = new Map();
  for (const r of rows) {
    const l = r.last;
    map.set(String(r._id), {
      id: l._id,
      status: l.status,
      availability: l.availability || null,
      remarks: l.remarks || '',
      followUpAt: l.followUpAt || null,
      followUpRemarks: l.followUpRemarks || '',
      at: l.createdAt,
      by: r.by[0]?.name || null,
      attempts: r.attempts,
    });
  }
  return map;
}

/** Which tab a student's latest call puts them in. */
export function callGroup(summary) {
  if (!summary) return 'not_called';
  if (summary.status === 'answered') return summary.availability || 'not_sure';
  if (summary.status === 'wrong_number') return 'wrong_number';
  return 'not_reached'; // not answered, busy, switched off, asked to call back
}

/** A follow-up is due when one is set for today or earlier and the student hasn't given a final answer. */
export function followUpDue(summary, until = endOfToday()) {
  return Boolean(summary?.followUpAt && new Date(summary.followUpAt) <= until
    && !['available', 'not_available', 'wrong_number'].includes(callGroup(summary)));
}

/**
 * Each student's latest call for any day (Map id -> summary with `day`), for reports.
 * With no ids: every student who has been called.
 */
export async function latestCallsAnyDay(studentIds) {
  const match = studentIds ? { student: { $in: studentIds.map((id) => new ObjectId(String(id))) } } : {};
  const rows = await CallLog.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$student', last: { $first: '$$ROOT' }, attempts: { $sum: 1 } } },
    { $lookup: { from: 'internshipdays', localField: 'last.day', foreignField: '_id', as: 'day', pipeline: [{ $project: { title: 1, date: 1 } }] } },
  ]);
  return new Map(rows.map((r) => [String(r._id), {
    status: r.last.status,
    availability: r.last.availability || null,
    remarks: r.last.remarks || '',
    followUpAt: r.last.followUpAt || null,
    followUpRemarks: r.last.followUpRemarks || '',
    at: r.last.createdAt,
    attempts: r.attempts,
    day: r.day[0] || null,
  }]));
}

/** Report filter on the latest call: a Mongo condition on _id, or null for an unknown group. */
export async function callStatusCondition(group) {
  if (!CALL_TABS.includes(group)) return null;
  const latest = await latestCallsAnyDay();
  const until = endOfToday();
  if (group === 'not_called') return { _id: { $nin: [...latest.keys()].map((id) => new ObjectId(id)) } };
  const ids = [...latest].filter(([, s]) => (group === 'followup' ? followUpDue(s, until) : callGroup(s) === group)).map(([id]) => new ObjectId(id));
  return { _id: { $in: ids } };
}

/** "Available · 5 Jan" style text for exports. */
const STATUS_TEXT = { answered: 'Answered', not_answered: 'Not answered', busy: 'Busy', switched_off: 'Switched off', call_back: 'Call back', wrong_number: 'Wrong number' };
const AVAIL_TEXT = { available: 'Available', not_sure: 'Not sure', not_available: 'Not available' };
export const CALL_GROUP_TEXT = {
  not_called: 'Not called', followup: 'Follow-up due', available: 'Available', not_sure: 'Not sure',
  not_available: 'Not available', not_reached: 'Not reached', wrong_number: 'Wrong number',
};
export function callText(c) {
  if (!c) return { result: 'Not called', status: '', availability: '' };
  const status = STATUS_TEXT[c.status] || c.status;
  const availability = AVAIL_TEXT[c.availability] || '';
  return { result: availability || (c.attempts > 1 ? `${status} x${c.attempts}` : status), status, availability };
}

export const CALL_TABS = ['not_called', 'followup', 'available', 'not_sure', 'not_available', 'not_reached', 'wrong_number'];

/**
 * Students list in "calling for a day" mode: only students who can still be added to that day
 * (or are already on it), each with their latest call; `call` picks a tab.
 * Returns the narrowed filter, the summaries and a count for every tab.
 */
export async function callingFilter(baseFilter, day, tab) {
  const filter = {
    $and: [baseFilter, { $or: [{ internshipStatus: { $in: ASSIGNABLE_STATUSES } }, { 'internship.day': day._id }] }],
  };
  const [ids, summaries] = await Promise.all([
    Student.find(filter).select('_id').lean().then((rows) => rows.map((r) => String(r._id))),
    latestCalls(day._id),
  ]);
  const until = endOfToday();
  const counts = { all: ids.length, followup: 0 };
  for (const g of CALL_TABS) if (g !== 'followup') counts[g] = 0;
  const inTab = [];
  for (const id of ids) {
    const s = summaries.get(id);
    const g = callGroup(s);
    counts[g] += 1;
    const due = followUpDue(s, until);
    if (due) counts.followup += 1;
    if (tab === 'followup' ? due : g === tab) inTab.push(id);
  }
  if (CALL_TABS.includes(tab)) filter.$and.push({ _id: { $in: inTab.map((id) => new ObjectId(id)) } });
  return { filter, summaries, counts };
}
