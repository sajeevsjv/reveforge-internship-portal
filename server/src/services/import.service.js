import { readTable } from './fileReader.js';
import { College } from '../models/College.js';
import { Student } from '../models/Student.js';
import { ImportLog } from '../models/ImportLog.js';
import { findCollegesByKeys } from './college.service.js';
import {
  clean, normalizePhone, normalizeEmail, normalizeYear, normalizePassingYear,
  formatName, formatPlace, formatDepartment, collegeKey,
} from '../utils/normalize.js';

// Student field -> accepted CSV header spellings (compared lowercase, letters/digits only).
// Columns not listed here (Quiz match, WhatsApp, Status, Last note...) are ignored.
export const FIELD_ALIASES = {
  name: ['name', 'studentname', 'fullname', 'candidatename'],
  phone: ['phone', 'phoneno', 'phonenumber', 'mobile', 'mobileno', 'mobilenumber', 'contact', 'contactno', 'contactnumber'],
  email: ['email', 'emailid', 'emailaddress', 'mail', 'mailid'],
  college: ['college', 'collegename', 'institution', 'institute'],
  course: ['course', 'degree', 'program', 'programme'],
  department: ['department', 'dept', 'branch', 'specialization', 'specialisation', 'subject', 'stream'],
  year: ['year', 'currentyear', 'yearofstudy', 'studyyear'],
  yearOfPassing: ['yearofpassing', 'passingyear', 'passoutyear', 'yop', 'graduationyear', 'passedoutyear'],
  interestedIn: ['interestedin', 'interest', 'interests', 'areaofinterest', 'interesteddomain'],
  place: ['place', 'location', 'city', 'town', 'hometown', 'native'],
};
// Course is optional: rows without it are imported and flagged so it can be added later.
export const REQUIRED_FIELDS = ['name', 'phone', 'college'];

const headerKey = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');

export function mapHeaders(headers) {
  const mapping = {};
  const used = new Set();
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    const header = headers.find((h) => !used.has(h) && aliases.includes(headerKey(h)));
    if (header) {
      mapping[field] = header;
      used.add(header);
    }
  }
  return { mapping, ignored: headers.filter((h) => !used.has(h)) };
}

/**
 * Parses + validates a .csv / .xlsx student file. Nothing is written to the database.
 * required: columns that must exist. Rows missing name/college are errors only when
 * those columns are required; otherwise the row is kept and flagged `incomplete`.
 */
export async function parseStudentFile(buffer, fileName, { required = REQUIRED_FIELDS } = {}) {
  const table = await readTable(buffer, fileName);
  if (table.fatal) return table;
  const { headers, records } = table;
  const { mapping, ignored } = mapHeaders(headers);
  const missing = required.filter((f) => !mapping[f]);
  if (missing.length) {
    return { fatal: `Missing required column(s): ${missing.join(', ')}`, mapping, ignored, headers };
  }

  const get = (rec, field) => (mapping[field] ? rec[mapping[field]] : undefined);
  const rows = [];
  const errors = [];
  const warnings = [];
  const seenPhones = new Map();

  const isRequired = (f) => required.includes(f);

  records.forEach((rec) => {
    const rowNo = rec.__row;
    const rawPhone = clean(get(rec, 'phone'));
    const name = formatName(get(rec, 'name'));
    const phone = normalizePhone(rawPhone);
    const collegeName = clean(get(rec, 'college'));
    const course = clean(get(rec, 'course'));

    const problems = [];
    const incomplete = [];
    if (!rawPhone) problems.push('phone is empty');
    else if (!phone) problems.push(`invalid phone "${rawPhone}"`);
    for (const [field, value] of [['name', name], ['college', collegeName]]) {
      if (value) continue;
      if (isRequired(field)) problems.push(`${field} is empty`);
      else incomplete.push(field);
    }
    if (phone && seenPhones.has(phone)) problems.push(`duplicate phone in file (same as row ${seenPhones.get(phone)})`);

    if (problems.length) {
      errors.push({ row: rowNo, name: name || '', phone: rawPhone || '', reason: problems.join('; ') });
      return;
    }
    seenPhones.set(phone, rowNo);

    const email = normalizeEmail(get(rec, 'email'));
    if (email.invalid) warnings.push({ row: rowNo, message: `Invalid email "${clean(get(rec, 'email'))}" skipped` });

    const rawYear = clean(get(rec, 'year'));
    const year = normalizeYear(rawYear);
    if (rawYear && !year) warnings.push({ row: rowNo, message: `Could not read year "${rawYear}"` });

    const rawYop = clean(get(rec, 'yearOfPassing'));
    const yearOfPassing = normalizePassingYear(rawYop);
    if (rawYop && !yearOfPassing) warnings.push({ row: rowNo, message: `Could not read year of passing "${rawYop}"` });

    rows.push({
      row: rowNo,
      name,
      phone,
      email: email.value,
      collegeName,
      course: course || undefined, // never blanks an existing student's course
      department: formatDepartment(get(rec, 'department')),
      year: year ?? undefined,
      yearOfPassing: yearOfPassing ?? undefined,
      interestedIn: clean(get(rec, 'interestedIn')),
      place: formatPlace(get(rec, 'place')),
      ...(incomplete.length && { incomplete }),
    });
  });

  const noCourse = rows.filter((r) => !r.course).length;
  return { headers, mapping, ignored, totalRows: records.length, rows, errors, warnings, noCourse };
}

/** Preview: parse + tell how many are new vs already in the database. */
export async function previewImport(buffer, fileName) {
  const parsed = await parseStudentFile(buffer, fileName);
  if (parsed.fatal) return parsed;

  const existing = await Student.find({ phone: { $in: parsed.rows.map((r) => r.phone) } })
    .select('phone')
    .lean();
  const existingSet = new Set(existing.map((s) => s.phone));
  const colleges = [...new Set(parsed.rows.map((r) => r.collegeName))];

  return {
    headers: parsed.headers,
    mapping: parsed.mapping,
    ignored: parsed.ignored,
    totalRows: parsed.totalRows,
    validRows: parsed.rows.length,
    newStudents: parsed.rows.filter((r) => !existingSet.has(r.phone)).length,
    existingStudents: parsed.rows.filter((r) => existingSet.has(r.phone)).length,
    colleges,
    sample: parsed.rows.slice(0, 25).map((r) => ({ ...r, existing: existingSet.has(r.phone) })),
    errors: parsed.errors,
    warnings: parsed.warnings,
    noCourse: parsed.noCourse,
  };
}

export async function resolveColleges(names) {
  const byKey = new Map();
  for (const name of names) {
    const key = collegeKey(name);
    if (!byKey.has(key)) byKey.set(key, name);
  }
  // Matches a college's own key or a spelling merged into it earlier.
  const idByKey = await findCollegesByKeys([...byKey.keys()]);

  const toCreate = [...byKey.entries()]
    .filter(([key]) => !idByKey.has(key))
    .map(([key, name]) => {
      const parts = name.split(',');
      return { name, key, city: parts.length > 1 ? formatPlace(parts.at(-1)) : undefined };
    });
  if (toCreate.length) {
    const created = await College.insertMany(toCreate);
    created.forEach((c) => idByKey.set(c.key, c._id));
  }
  return { idByKey, created: toCreate.length };
}

export const PROFILE_FIELDS = ['name', 'email', 'course', 'department', 'year', 'yearOfPassing', 'interestedIn', 'place'];

/**
 * Imports students. Matching is by phone: existing students get their profile updated,
 * but their internship status / record is never touched by an import.
 */
export async function importStudents(buffer, { fileName, userId } = {}) {
  const parsed = await parseStudentFile(buffer, fileName);
  if (parsed.fatal) return parsed;

  const log = await ImportLog.create({ fileName, uploadedBy: userId, totalRows: parsed.totalRows });
  const { idByKey, created } = await resolveColleges(parsed.rows.map((r) => r.collegeName));

  // Load existing students so only new / actually-changed rows are written.
  const existing = await Student.find({ phone: { $in: parsed.rows.map((r) => r.phone) } })
    .select(['phone', 'college', ...PROFILE_FIELDS])
    .lean();
  const existingByPhone = new Map(existing.map((s) => [s.phone, s]));

  let unchanged = 0;
  const writeRows = [];
  const ops = [];
  for (const r of parsed.rows) {
    const set = { college: idByKey.get(collegeKey(r.collegeName)) };
    for (const f of PROFILE_FIELDS) if (r[f] !== undefined) set[f] = r[f]; // never blank-out existing data

    const current = existingByPhone.get(r.phone);
    if (current && Object.entries(set).every(([k, v]) => String(current[k] ?? '') === String(v))) {
      unchanged += 1;
      continue;
    }
    writeRows.push(r);
    ops.push({
      updateOne: {
        filter: { phone: r.phone },
        update: {
          $set: set,
          $setOnInsert: { phone: r.phone, internshipStatus: 'eligible', internship: null, importBatch: log._id },
        },
        upsert: true,
      },
    });
  }

  let inserted = 0;
  let modified = 0;
  const errors = [...parsed.errors];
  const CHUNK = 500;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const slice = ops.slice(i, i + CHUNK);
    try {
      const res = await Student.bulkWrite(slice, { ordered: false });
      inserted += res.upsertedCount;
      modified += res.modifiedCount;
    } catch (err) {
      // Partial failure: count what succeeded, record failed rows.
      const res = err.result;
      if (res) {
        inserted += res.upsertedCount ?? res.nUpserted ?? 0;
        modified += res.modifiedCount ?? res.nModified ?? 0;
      }
      for (const we of err.writeErrors || []) {
        const r = writeRows[i + we.index];
        errors.push({ row: r.row, name: r.name, phone: r.phone, reason: we.errmsg || 'database error' });
      }
      if (!err.writeErrors) throw err;
    }
  }

  log.inserted = inserted;
  log.updated = modified;
  log.unchanged = unchanged;
  log.failed = errors.length;
  log.collegesCreated = created;
  log.errors = errors.slice(0, 1000);
  log.warnings = parsed.warnings.slice(0, 1000);
  await log.save();
  return { ...log.toObject(), noCourse: parsed.noCourse };
}
