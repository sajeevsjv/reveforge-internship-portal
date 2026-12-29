import { Student } from '../models/Student.js';
import { InternshipDay } from '../models/InternshipDay.js';
import { env } from '../config/env.js';
import { countsFor, todayUtc } from './day.controller.js';
import { globalWarnings } from '../services/warnings.service.js';

const countBy = (field, match = {}) =>
  Student.aggregate([
    { $match: match },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);

export async function dashboard(_req, res) {
  const today = todayUtc();
  const [total, byStatus, byCourse, byInterest, byYear, byCollege, [todayDay], nextDay, conductedDays, upcomingCount, awaitingCompletion] = await Promise.all([
    Student.countDocuments(),
    countBy('internshipStatus'),
    countBy('course', { internshipStatus: 'eligible' }),
    countBy('interestedIn', { internshipStatus: 'eligible' }),
    countBy('year', { internshipStatus: 'eligible' }),
    Student.aggregate([
      { $group: { _id: '$college', total: { $sum: 1 }, eligible: { $sum: { $cond: [{ $eq: ['$internshipStatus', 'eligible'] }, 1, 0] } } } },
      { $lookup: { from: 'colleges', localField: '_id', foreignField: '_id', as: 'college' } },
      { $unwind: '$college' },
      { $project: { _id: 0, collegeId: '$_id', name: '$college.name', total: 1, eligible: 1 } },
      { $sort: { total: -1 } },
    ]),
    InternshipDay.find({ date: today }).lean(), // today's internship (dates are unique, so at most one)
    InternshipDay.findOne({ date: { $gt: today }, status: { $ne: 'completed' } }).sort({ date: 1 }).lean(),
    InternshipDay.find({ status: 'completed' }).sort({ date: -1 }).select('date title capacity status').lean(),
    InternshipDay.countDocuments({ date: { $gt: today }, status: { $ne: 'completed' } }),
    InternshipDay.find({ date: { $lt: today }, status: { $ne: 'completed' } }).sort({ date: -1 }).select('date title status').lean(),
  ]);

  const counts = await countsFor([...conductedDays, ...(todayDay ? [todayDay] : []), ...(nextDay ? [nextDay] : [])].map((d) => d._id));
  const withCounts = (d) => d && { ...d, counts: counts(d._id) };
  const conducted = conductedDays.map((d) => {
    const c = counts(d._id);
    return { ...d, counts: c, attendanceRate: c.total ? Math.round((c.present / c.total) * 100) : 0 };
  });

  const status = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  res.json({
    org: env.org,
    total,
    status: {
      eligible: status.eligible || 0,
      assigned: status.assigned || 0,
      completed: status.completed || 0,
      absent: status.absent || 0,
    },
    eligibleByCourse: byCourse,
    eligibleByInterest: byInterest,
    eligibleByYear: byYear,
    byCollege,
    currentDay: withCounts(todayDay),
    nextDay: withCounts(nextDay),
    internships: {
      conducted: conducted.length,
      upcoming: upcomingCount,
      studentsTrained: conducted.reduce((n, d) => n + d.counts.present, 0),
      studentsAssessed: conducted.reduce((n, d) => n + d.counts.scored, 0),
      avgPercentage: (() => {
        const scored = conducted.filter((d) => d.counts.avgPercentage != null);
        const n = scored.reduce((s, d) => s + d.counts.scored, 0);
        return n ? Math.round((scored.reduce((s, d) => s + d.counts.avgPercentage * d.counts.scored, 0) / n) * 10) / 10 : null;
      })(),
      awaitingCompletion,
      list: conducted,
    },
  });
}

/** Warning cards for the Students list and the dashboard. */
export async function warnings(req, res) {
  res.json({ cards: await globalWarnings({ admin: req.user.role === 'admin' }) });
}

