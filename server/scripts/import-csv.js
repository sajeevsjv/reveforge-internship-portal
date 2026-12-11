// Usage: npm run import:csv -- path/to/students.csv
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { importStudents } from '../src/services/import.service.js';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run import:csv -- <file.csv>');
  process.exit(1);
}
await connectDB();
const result = await importStudents(fs.readFileSync(file), { fileName: path.basename(file) });
if (result.fatal) {
  console.error(result.fatal);
} else {
  const { totalRows, inserted, updated, unchanged, failed, collegesCreated, errors, warnings } = result;
  console.log({ totalRows, inserted, updated, unchanged, failed, collegesCreated, warnings: warnings.length });
  errors.forEach((e) => console.log(`  row ${e.row}: ${e.reason}`));
  warnings.forEach((w) => console.log(`  warn row ${w.row}: ${w.message}`));
}
await mongoose.disconnect();
