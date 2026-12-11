import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { InternshipDay } from '../models/InternshipDay.js';
import { Student } from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';
import { EMAIL_RE, clean } from '../utils/normalize.js';

const ROLES = ['admin', 'evaluator'];
const MIN_PASSWORD = 8;

const checkPassword = (p) => {
  if (typeof p !== 'string' || p.length < MIN_PASSWORD) throw new ApiError(400, `Password must be at least ${MIN_PASSWORD} characters`);
};

export async function listUsers(req, res) {
  const filter = {};
  if (ROLES.includes(String(req.query.role))) filter.role = String(req.query.role);
  if (req.query.active === 'true') filter.active = true;
  const items = await User.find(filter).sort({ role: 1, name: 1 });
  res.json({ items });
}

export async function createUser(req, res) {
  const b = req.body || {};
  const name = clean(b.name);
  const email = String(b.email || '').toLowerCase().trim();
  const role = ROLES.includes(b.role) ? b.role : 'evaluator';
  if (!name) throw new ApiError(400, 'Name is required');
  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'Enter a valid email');
  checkPassword(b.password);
  const user = await User.create({ name, email, role, passwordHash: await User.hashPassword(b.password) });
  res.status(201).json(user);
}

export async function updateUser(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid user');
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  const b = req.body || {};
  const isSelf = String(user._id) === String(req.user._id);

  if (b.name !== undefined) {
    user.name = clean(b.name);
    if (!user.name) throw new ApiError(400, 'Name is required');
  }
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role)) throw new ApiError(400, 'Invalid role');
    if (isSelf && b.role !== 'admin') throw new ApiError(400, 'You cannot remove your own admin role');
    user.role = b.role;
  }
  if (b.active !== undefined) {
    if (isSelf && !b.active) throw new ApiError(400, 'You cannot deactivate your own account');
    user.active = Boolean(b.active);
  }
  if (b.password) {
    checkPassword(b.password);
    user.passwordHash = await User.hashPassword(b.password);
  }
  if (user.isModified('role') || (user.isModified('active') && !user.active)) {
    const admins = await User.countDocuments({ role: 'admin', active: true, _id: { $ne: user._id } });
    if (!admins && (user.role !== 'admin' || !user.active)) throw new ApiError(400, 'There must be at least one active admin');
  }
  await user.save();
  res.json(user);
}

async function loadOther(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid user');
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found. It may already have been deleted.');
  if (String(user._id) === String(req.user._id)) throw new ApiError(400, 'You cannot delete your own account');
  return user;
}

const markedBy = (id) => ({
  $or: [{ 'internship.aptitude.evaluatedBy': id }, { 'internship.gd.evaluatedBy': id }, { 'internship.hr.evaluatedBy': id }],
});

/** What deleting this user would touch, shown in the confirmation popup. */
export async function userUsage(req, res) {
  const user = await loadOther(req);
  const [days, upcomingDays, studentsMarked] = await Promise.all([
    InternshipDay.countDocuments({ evaluators: user._id }),
    InternshipDay.countDocuments({ evaluators: user._id, status: { $ne: 'completed' } }),
    Student.countDocuments(markedBy(user._id)),
  ]);
  res.json({ days, upcomingDays, studentsMarked });
}

export async function deleteUser(req, res) {
  const user = await loadOther(req);
  if (user.role === 'admin' && user.active) {
    const others = await User.countDocuments({ role: 'admin', active: true, _id: { $ne: user._id } });
    if (!others) throw new ApiError(400, 'There must be at least one active admin');
  }
  // Take them off every internship's evaluator list. Marks they entered stay as they are;
  // only the "evaluated by" name stops showing on scorecards.
  await InternshipDay.updateMany({ evaluators: user._id }, { $pull: { evaluators: user._id } });
  await user.deleteOne();
  res.json({ ok: true });
}

export async function changeOwnPassword(req, res) {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await user.checkPassword(String(req.body?.currentPassword || '')))) throw new ApiError(400, 'Current password is incorrect');
  checkPassword(req.body?.newPassword);
  user.passwordHash = await User.hashPassword(req.body.newPassword);
  await user.save();
  res.json({ ok: true });
}
