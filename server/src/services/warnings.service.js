import mongoose from 'mongoose';
import { CallLog } from '../models/CallLog.js';
import { Student, ASSIGNABLE_STATUSES } from '../models/Student.js';
import { InternshipDay } from '../models/InternshipDay.js';
import { callGroup, endOfToday } from './call.service.js';

// Warning cards: things worth fixing before they cause trouble later (AI remarks, scorecards, calls).
// Each card: { key, tone: 'warn' | 'info', title, text, actions: [{ label, to }] }.

const { ObjectId } = mongoose.Types;
const FINAL = ['available', 'not_available', 'wrong_number'];
const noCourse = { course: { $in: [null, ''] } };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Internship days are stored as midnight UTC of their date; "today" is the date in India.
function todayDate() {
  const d = new Date(Date.now() + 330 * 60_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * Call follow-up state for open days: per day, students whose follow-up is overdue/due today,
 * and students whose last answer isn't final but have no follow-up date at all.
 * Only students who can still be added to a day are counted.
 */
async function followUpsByDay(days) {
  if (!days.length) return new Map();
  const rows = await CallLog.aggregate([
    { $match: { day: { $in: days.map((d) => d._id) } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: { day: '$day', student: '$student' }, last: { $first: '$$ROOT' } } },
  ]);
  const studentIds = [...new Set(rows.map((r) => String(r._id.student)))].map((id) => new ObjectId(id));
  const open = new Set(
    (await Student.find({ _id: { $in: studentIds }, internshipStatus: { $in: ASSIGNABLE_STATUSES } }).select('_id').lean())
      .map((s) => String(s._id)),
  );
  const until = endOfToday();
  const out = new Map(days.map((d) => [String(d._id), { day: d, due: 0, noDate: 0 }]));
  for (const r of rows) {
    if (!open.has(String(r._id.student))) continue;
    const l = r.last;
    if (FINAL.includes(callGroup(l))) continue;
    const entry = out.get(String(r._id.day));
    if (!l.followUpAt) entry.noDate += 1;
    else if (new Date(l.followUpAt) <= until) entry.due += 1;
  }
  return out;
}

function followUpCards(byDay) {
  const cards = [];
  const due = [...byDay.values()].filter((e) => e.due);
  if (due.length) {
    const total = due.reduce((a, e) => a + e.due, 0);
    cards.push({
      key: 'followups-due',
      tone: 'warn',
      title: `${plural(total, 'call follow-up')} due`,
      text: 'These students asked to be called back or did not pick up, and their follow-up time has come.',
      actions: due.map((e) => ({ label: `${e.due} for ${shortDate(e.day.date)}`, to: `/students?calling=${e.day._id}&call=followup` })),
    });
  }
  const noDate = [...byDay.values()].filter((e) => e.noDate);
  if (noDate.length) {
    const total = noDate.reduce((a, e) => a + e.noDate, 0);
    cards.push({
      key: 'followups-missing',
      tone: 'warn',
      title: `${plural(total, 'student')} without a follow-up date`,
      text: 'Their last call has no final answer (not reached, busy, not sure…), but no follow-up was set, so they may be forgotten.',
      actions: noDate.map((e) => ({ label: `${e.noDate} for ${shortDate(e.day.date)}`, to: `/students?calling=${e.day._id}&call=not_reached` })),
    });
  }
  return cards;
}

/** Warnings for the Students list and the dashboard. */
export async function globalWarnings({ admin }) {
  const cards = [];
  const missingCourse = await Student.countDocuments({ ...noCourse, internshipStatus: { $ne: 'completed' } });
  if (missingCourse) {
    cards.push({
      key: 'no-course',
      tone: 'warn',
      title: `${plural(missingCourse, 'student')} without a course`,
      text: 'Without a course, AI remarks can’t suggest matching Reveforge programs and the scorecard shows no course. Add it before their internship.',
      actions: [{ label: 'Show them', to: '/students?missing=course' }],
    });
  }
  if (!admin) return cards;

  const openDays = await InternshipDay.find({ status: { $ne: 'completed' }, date: { $gte: todayDate() } })
    .sort({ date: 1 }).select('title date capacity evaluators').lean();
  cards.push(...followUpCards(await followUpsByDay(openDays)));

  // Soon (within 3 days): seats still open, or nobody to enter marks.
  const soon = openDays.filter((d) => d.date - todayDate() <= 3 * 86_400_000);
  if (soon.length) {
    const taken = await Student.aggregate([
      { $match: { 'internship.day': { $in: soon.map((d) => d._id) } } },
      { $group: { _id: '$internship.day', n: { $sum: 1 } } },
    ]);
    const takenBy = new Map(taken.map((t) => [String(t._id), t.n]));
    for (const d of soon) {
      const left = d.capacity - (takenBy.get(String(d._id)) || 0);
      if (left > 0) {
        cards.push({
          key: `seats-${d._id}`,
          tone: 'info',
          title: `${plural(left, 'seat')} still open on ${shortDate(d.date)}`,
          text: `${d.title}: ${d.capacity - left} of ${d.capacity} seats filled.`,
          actions: [{ label: 'Call students', to: `/students?calling=${d._id}` }, { label: 'Open day', to: `/days/${d._id}?tab=calls` }],
        });
      }
    }
  }
  return cards;
}

/** Warnings for one internship day (and its scorecard download). Also returns plain counts. */
export async function dayWarnings(day, { admin }) {
  const id = day._id;
  const attending = { 'internship.day': id, 'internship.attendance': { $ne: 'absent' } };
  const withMarks = { $or: ['aptitude', 'gd', 'hr'].map((r) => ({ [`internship.${r}.marks`]: { $type: 'number' } })) };
  const [noCourseList, scoredPresent, noRemarks] = await Promise.all([
    Student.find({ ...attending, ...noCourse }).select('name').sort({ name: 1 }).lean(),
    Student.countDocuments({ 'internship.day': id, 'internship.attendance': 'present', ...withMarks }),
    Student.countDocuments({ 'internship.day': id, 'internship.attendance': 'present', ...withMarks, 'internship.overallRemarks': { $in: [null, ''] } }),
  ]);
  const scorecardNoCourse = await Student.countDocuments({ 'internship.day': id, 'internship.attendance': 'present', ...withMarks, ...noCourse });

  const cards = [];
  if (noCourseList.length) {
    const names = noCourseList.slice(0, 4).map((s) => s.name).join(', ');
    cards.push({
      key: 'no-course',
      tone: 'warn',
      title: `${plural(noCourseList.length, 'participant')} without a course`,
      text: `${names}${noCourseList.length > 4 ? ` and ${noCourseList.length - 4} more` : ''}. AI remarks will only offer general advice and the scorecard will show no course.`,
      actions: [{ label: 'Show them', to: `/students?day=${id}&missing=course` }],
    });
  }
  if (noRemarks) {
    cards.push({
      key: 'no-remarks',
      tone: 'warn',
      title: `${plural(noRemarks, 'scorecard')} without remarks`,
      text: 'These present students have marks but no personal remarks, so their scorecard will have an empty Performance section.',
      actions: [{ label: 'Write remarks', to: '?tab=marks' }],
    });
  }
  if (scoredPresent && !day.commonRemarks) {
    cards.push({
      key: 'no-common-remarks',
      tone: 'info',
      title: 'No common remarks for the day',
      text: 'Common remarks appear on every scorecard under “For all participants”. Optional, but worth adding.',
      actions: [{ label: 'Add common remarks', to: '?tab=marks' }],
    });
  }
  if (admin && day.status !== 'completed') {
    const byDay = await followUpsByDay([day]);
    cards.push(...followUpCards(byDay).map((c) => ({ ...c, actions: c.actions.map((a) => ({ ...a, label: 'Show them' })) })));
  }
  return {
    cards,
    counts: { noCourse: noCourseList.length, noRemarks, scoredPresent, scorecardNoCourse, commonRemarks: Boolean(day.commonRemarks) },
  };
}
