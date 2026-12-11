// Seeds the admin user from .env: ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD.
//
//   npm run seed:admin            create the admin if that email does not exist yet (safe to re-run)
//   npm run seed:admin -- --reset also update an existing user with that email: name, password,
//                                 role = admin, active = true (use it to recover a lost admin login)
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';

const reset = process.argv.includes('--reset');
const name = (process.env.ADMIN_NAME || 'Admin').trim();
const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';

const problems = [];
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push('ADMIN_EMAIL is missing or not a valid email');
if (password.length < 8) problems.push('ADMIN_PASSWORD must be at least 8 characters');
if (problems.length) {
  console.error(`Cannot seed admin:\n  - ${problems.join('\n  - ')}\nSet them in server/.env and run again.`);
  process.exit(1);
}

try {
  await connectDB();
  const existing = await User.findOne({ email });

  if (!existing) {
    await User.create({ name, email, passwordHash: await User.hashPassword(password), role: 'admin', active: true });
    console.log(`✔ Admin created: ${name} <${email}>`);
  } else if (reset) {
    existing.name = name;
    existing.role = 'admin';
    existing.active = true;
    existing.passwordHash = await User.hashPassword(password);
    await existing.save();
    console.log(`✔ Admin updated from .env: ${name} <${email}> (password reset, role admin, active)`);
  } else {
    console.log(`• ${email} already exists (role: ${existing.role}, ${existing.active ? 'active' : 'deactivated'}). Nothing changed.`);
    console.log('  Run "npm run seed:admin -- --reset" to apply the .env name/password and make it an active admin.');
  }
} catch (err) {
  console.error('Seeding failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
