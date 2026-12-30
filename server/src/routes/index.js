import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { uploadCsv } from '../middleware/upload.js';
import * as auth from '../controllers/auth.controller.js';
import * as imp from '../controllers/import.controller.js';
import * as students from '../controllers/student.controller.js';
import * as colleges from '../controllers/college.controller.js';
import * as stats from '../controllers/stats.controller.js';
import * as days from '../controllers/day.controller.js';
import * as users from '../controllers/user.controller.js';
import * as reports from '../controllers/report.controller.js';
import * as calls from '../controllers/call.controller.js';

const router = Router();
const admin = requireRole('admin');

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
// AI remarks cost money per call: a fair limit per signed-in user.
const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?._id}`,
  message: { message: 'Too many AI requests. Wait a few minutes and try again.' },
});

// Auth
router.post('/auth/login', loginLimiter, auth.login);
router.post('/auth/logout', auth.logout);
router.get('/auth/me', requireAuth, auth.me);

// Everything below needs a login
router.use(requireAuth);

// Own account
router.patch('/auth/password', users.changeOwnPassword);

// Users (admin)
router.get('/users', admin, users.listUsers);
router.post('/users', admin, users.createUser);
router.patch('/users/:id', admin, users.updateUser);
router.get('/users/:id/usage', admin, users.userUsage);
router.delete('/users/:id', admin, users.deleteUser);

// Dashboard
router.get('/stats/dashboard', stats.dashboard);
router.get('/stats/warnings', stats.warnings);

// CSV import (admin)
router.get('/import/template', admin, imp.template);
router.get('/import/columns', admin, imp.columns);
router.post('/import/preview', admin, uploadCsv, imp.preview);
router.post('/import/students', admin, uploadCsv, imp.commit);
router.get('/import/logs', admin, imp.logs);
router.get('/import/logs/:id', admin, imp.logDetail);

// Students
router.get('/students', students.listStudents);
router.get('/students/filters', students.filterOptions);
router.get('/students/:id', students.getStudent);
router.post('/students', admin, students.createStudent);
router.patch('/students/:id', admin, students.updateStudent);
router.delete('/students/:id', admin, students.deleteStudent);

// Colleges
router.get('/colleges', colleges.listColleges);
router.get('/colleges/match', colleges.matchCollege);
router.post('/colleges', admin, colleges.createCollege);
router.patch('/colleges/:id', admin, colleges.updateCollege);
router.post('/colleges/:id/merge', admin, colleges.mergeColleges);
router.delete('/colleges/:id', admin, colleges.deleteCollege);

// Internship days
router.get('/days', days.listDays);
router.post('/days', admin, days.createDay);
router.get('/days/:id', days.getDay);
router.get('/days/:id/warnings', days.getDayWarnings);
router.patch('/days/:id', admin, days.updateDay);
router.patch('/days/:id/status', admin, days.setDayStatus);
router.delete('/days/:id', admin, days.deleteDay);

// Participants: selection, attendance
router.get('/days/:id/participants', days.listParticipants);
router.get('/days/:id/participants.csv', days.exportParticipants);
router.get('/days/:id/candidates', admin, days.listCandidates);
router.get('/days/:id/candidates/pick', admin, days.pickCandidates);
router.post('/days/:id/participants', admin, days.addStudents);
router.delete('/days/:id/participants/:studentId', admin, days.removeParticipant);
router.patch('/days/:id/attendance', days.markAttendance); // admin or assigned evaluator
router.post('/days/:id/assign/preview', admin, uploadCsv, days.previewAssignFile);
router.post('/days/:id/assign', admin, uploadCsv, days.assignFromFile);
router.put('/days/:id/marks', days.saveMarks); // admin or assigned evaluator
router.put('/days/:id/common-remarks', days.saveCommonRemarks); // admin or assigned evaluator
router.post('/days/:id/ai-remarks', aiLimiter, days.suggestRemarks); // admin or assigned evaluator

// Availability calls before a day (admin)
router.post('/days/:id/calls', admin, calls.logCall);
router.get('/days/:id/calls/available', admin, calls.availableForDay);
router.get('/students/:id/calls', admin, calls.studentCalls);
router.delete('/students/:id/calls', admin, calls.deleteStudentCalls);
router.get('/calls/overview', admin, calls.callsOverview);
router.patch('/calls/:id', admin, calls.updateCall);
router.delete('/calls/:id', admin, calls.deleteCall);

// Reports & downloads
router.get('/reports/students', reports.search);
router.get('/reports/students.pdf', reports.searchPdf);
router.get('/reports/students.xlsx', reports.searchXlsx);
router.get('/reports/students.csv', reports.searchCsv);
router.get('/reports/fields', reports.reportFields);
router.get('/reports/student/:id/scorecard.pdf', reports.studentScorecard);
router.get('/reports/day/:id/result-sheet.pdf', reports.dayPdf);
router.get('/reports/day/:id/result-sheet.xlsx', reports.dayXlsx);
router.get('/reports/day/:id/scorecards.zip', reports.dayScorecardsZip);

export default router;
