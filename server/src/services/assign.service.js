import { Student } from '../models/Student.js';
import { ImportLog } from '../models/ImportLog.js';
import { ApiError } from '../utils/ApiError.js';
import { collegeKey } from '../utils/normalize.js';
import { parseStudentFile, resolveColleges, PROFILE_FIELDS } from './import.service.js';
import { seatsTaken, assignBlocker, addToDay } from './participant.service.js';

// What will happen to each row of an "assign to day" file.
export const CATEGORIES = {
  assign: 'Will be assigned',
  new: 'Not in portal: will be added and assigned',
  missing_info: 'Not in portal: name, college or course missing, so cannot be added',
  on_this_day: 'Already on this day',
  other_day: 'Already assigned to another day',
  completed: 'Already completed the internship',
  invalid: 'Invalid row',
};

/** Reads the file and decides, row by row, what assigning it to `day` would do. */
async function classify(day, buffer, fileName) {
  const parsed = await parseStudentFile(buffer, fileName, { required: ['phone'] });
  if (parsed.fatal) throw new ApiError(400, parsed.fatal);

  const students = await Student.find({ phone: { $in: parsed.rows.map((r) => r.phone) } })
    .select('name phone college course internshipStatus internship')
    .populate('college', 'name')
    .populate('internship.day', 'title date')
    .lean();
  const byPhone = new Map(students.map((s) => [s.phone, s]));

  const rows = parsed.rows.map((r) => {
    const s = byPhone.get(r.phone);
    if (!s) {
      return {
        row: r.row,
        name: r.name || '',
        phone: r.phone,
        college: r.collegeName || '',
        course: r.course || '',
        category: r.incomplete ? 'missing_info' : 'new',
        note: r.incomplete ? `Missing: ${r.incomplete.join(', ')}` : '',
        parsed: r,
      };
    }
    const blocker = assignBlocker(s, day);
    let category = 'assign';
    let note = s.internshipStatus === 'absent' ? 'Was absent earlier, gets another chance' : '';
    if (blocker === 'already on this day') category = 'on_this_day';
    else if (blocker === 'already completed the internship') category = 'completed';
    else if (blocker) {
      category = 'other_day';
      note = s.internship?.day?.title ? `On ${s.internship.day.title}` : '';
    }
    return { row: r.row, name: s.name, phone: s.phone, college: s.college?.name || '', course: s.course, category, note, studentId: s._id };
  });

  for (const e of parsed.errors) {
    rows.push({ row: e.row, name: e.name, phone: e.phone, college: '', course: '', category: 'invalid', note: e.reason });
  }
  rows.sort((a, b) => a.row - b.row);

  const counts = Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, 0]));
  rows.forEach((r) => {
    counts[r.category] += 1;
  });

  return { rows, counts, mapping: parsed.mapping, totalRows: parsed.totalRows, warnings: parsed.warnings };
}

export async function previewAssign(day, buffer, fileName) {
  const { rows, counts, mapping, totalRows, warnings } = await classify(day, buffer, fileName);
  const seatsLeft = Math.max(0, day.capacity - (await seatsTaken(day._id)));
  return {
    totalRows,
    mapping,
    counts,
    labels: CATEGORIES,
    seatsLeft,
    canCreate: Boolean(mapping.name && mapping.college && mapping.course),
    rows: rows.map(({ parsed, studentId, ...r }) => r), // eslint-disable-line no-unused-vars
    warnings,
  };
}

/** Assigns the file's students to the day. Optionally adds students who are not in the portal yet. */
export async function commitAssign(day, buffer, fileName, { createMissing = false, userId } = {}) {
  if (day.status === 'completed') throw new ApiError(409, 'This internship day is completed. Reopen it to make changes.');
  const { rows, counts } = await classify(day, buffer, fileName);

  const existingIds = rows.filter((r) => r.category === 'assign').map((r) => r.studentId);
  const newRows = createMissing ? rows.filter((r) => r.category === 'new') : [];
  const wanted = existingIds.length + newRows.length;
  if (!wanted) throw new ApiError(400, 'No students in this file can be assigned to this day.');

  // Check seats before creating anyone, so a full day never leaves half-done work.
  const seatsLeft = day.capacity - (await seatsTaken(day._id));
  if (wanted > seatsLeft) {
    throw new ApiError(409, `This file has ${wanted} students to assign but only ${Math.max(0, seatsLeft)} seat(s) are left. Increase the seats or remove some rows.`);
  }

  let created = 0;
  const newIds = [];
  if (newRows.length) {
    const log = await ImportLog.create({ fileName: `${fileName} (assigned to ${day.title})`, uploadedBy: userId, totalRows: newRows.length });
    const { idByKey, created: collegesCreated } = await resolveColleges(newRows.map((r) => r.parsed.collegeName));
    const docs = newRows.map(({ parsed: p }) => {
      const doc = { phone: p.phone, college: idByKey.get(collegeKey(p.collegeName)), importBatch: log._id };
      for (const f of PROFILE_FIELDS) if (p[f] !== undefined) doc[f] = p[f];
      return doc;
    });
    const inserted = await Student.insertMany(docs, { ordered: false });
    created = inserted.length;
    newIds.push(...inserted.map((s) => s._id));
    Object.assign(log, { inserted: created, collegesCreated });
    await log.save();
  }

  const result = await addToDay(day, [...existingIds, ...newIds], userId);
  return {
    ...result,
    created,
    notAssigned: {
      on_this_day: counts.on_this_day,
      other_day: counts.other_day,
      completed: counts.completed,
      missing_info: counts.missing_info,
      invalid: counts.invalid,
      new_not_added: createMissing ? 0 : counts.new,
    },
  };
}
