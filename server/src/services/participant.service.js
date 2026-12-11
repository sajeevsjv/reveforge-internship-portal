import { Student, ASSIGNABLE_STATUSES } from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';

/** Seats taken on a day. */
export const seatsTaken = (dayId) => Student.countDocuments({ 'internship.day': dayId });

/** Why a student cannot be added to this day, or null if they can. */
export function assignBlocker(student, day) {
  if (student.internship?.day && String(student.internship.day?._id || student.internship.day) === String(day._id)) {
    return 'already on this day';
  }
  if (!ASSIGNABLE_STATUSES.includes(student.internshipStatus)) {
    return student.internshipStatus === 'completed' ? 'already completed the internship' : 'already assigned to another day';
  }
  return null;
}

/**
 * Adds confirmed students to a day. Enforces seats and the one-internship rule.
 * Students who were absent earlier keep that attempt in history.
 */
export async function addToDay(day, studentIds, userId) {
  if (day.status === 'completed') throw new ApiError(409, 'This internship day is completed. Reopen it to make changes.');
  const ids = [...new Set(studentIds.map(String))];
  if (!ids.length) throw new ApiError(400, 'Select at least one student');

  const remaining = day.capacity - (await seatsTaken(day._id));
  if (remaining <= 0) throw new ApiError(409, `This day is full (${day.capacity} seats).`);
  if (ids.length > remaining) {
    throw new ApiError(409, `Only ${remaining} seat(s) left on this day, but ${ids.length} students were selected.`);
  }

  const students = await Student.find({ _id: { $in: ids } }).select('name internshipStatus internship').lean();
  const now = new Date();
  const ops = [];
  const skipped = [];

  for (const s of students) {
    const blocker = assignBlocker(s, day);
    if (blocker) {
      skipped.push({ id: s._id, name: s.name, reason: blocker });
      continue;
    }
    const update = {
      $set: {
        internshipStatus: 'assigned',
        internship: { day: day._id, assignedAt: now, assignedBy: userId, attendance: 'pending' },
      },
    };
    if (s.internship?.day && s.internshipStatus === 'absent') {
      update.$push = {
        attemptHistory: { day: s.internship.day, assignedAt: s.internship.assignedAt, outcome: 'absent', closedAt: now },
      };
    }
    // Filter on the status we read, so a concurrent request can't double-book the student.
    ops.push({ updateOne: { filter: { _id: s._id, internshipStatus: s.internshipStatus }, update } });
  }

  let added = 0;
  if (ops.length) {
    const result = await Student.bulkWrite(ops, { ordered: false });
    added = result.modifiedCount;
    if (added < ops.length) skipped.push({ reason: `${ops.length - added} student(s) were changed by someone else, try again` });
  }
  const notFound = ids.length - students.length;
  if (notFound) skipped.push({ reason: `${notFound} student(s) not found` });
  return { added, skipped };
}
