// Creates the first admin user from .env (ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD).
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';

await connectDB();
const email = (process.env.ADMIN_EMAIL || '').toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env');
  process.exit(1);
}
const existing = await User.findOne({ email });
if (existing) {
  console.log(`Admin already exists: ${email}`);
} else {
  await User.create({
    name: process.env.ADMIN_NAME || 'Admin',
    email,
    passwordHash: await User.hashPassword(password),
    role: 'admin',
  });
  console.log(`Admin created: ${email}  (change the password after first login)`);
}
await mongoose.disconnect();
