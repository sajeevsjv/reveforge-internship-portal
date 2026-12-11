import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { COOKIE_NAME, cookieOptions, signToken } from '../middleware/auth.js';

export async function login(req, res) {
  const email = String(req.body?.email || '').toLowerCase().trim();
  const password = String(req.body?.password || '');
  if (!email || !password) throw new ApiError(400, 'Email and password are required');

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !user.active || !(await user.checkPassword(password))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  res.cookie(COOKIE_NAME, signToken(user), cookieOptions);
  res.json({ user });
}

export function logout(_req, res) {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: undefined });
  res.json({ ok: true });
}

export function me(req, res) {
  res.json({ user: req.user });
}
