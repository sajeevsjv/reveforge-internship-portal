import mongoose from 'mongoose';
import { College } from '../models/College.js';
import { Student } from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';
import { clean, collegeKey, formatPlace } from '../utils/normalize.js';
import { findCollegeByName, similarColleges } from '../services/college.service.js';

const brief = (c) => ({ _id: c._id, name: c.name, city: c.city });

async function loadCollege(id) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid college');
  const college = await College.findById(id);
  if (!college) throw new ApiError(404, 'College not found');
  return college;
}

/** Another college already using this name (its key or a merged spelling)? */
async function assertNameFree(name, exceptId) {
  const other = await findCollegeByName(name);
  if (other && String(other._id) !== String(exceptId)) {
    throw new ApiError(409, `This is the same college as "${other.name}". Merge them instead.`, { existingId: String(other._id) });
  }
}

export async function listColleges(_req, res) {
  const [colleges, counts] = await Promise.all([
    College.find().sort({ name: 1 }).lean(),
    Student.aggregate([
      { $group: { _id: { college: '$college', status: '$internshipStatus' }, n: { $sum: 1 } } },
    ]),
  ]);
  const stats = {};
  for (const { _id, n } of counts) {
    const k = String(_id.college);
    stats[k] ??= { total: 0 };
    stats[k][_id.status] = n;
    stats[k].total += n;
  }
  res.json({
    items: colleges.map((c) => ({
      ...c,
      stats: stats[String(c._id)] || { total: 0 },
      possibleDuplicates: similarColleges(c.key, colleges, c._id).map(brief),
    })),
  });
}

/** GET /colleges/match?name= : the existing college for a typed name, or similar ones ("Did you mean …?"). */
export async function matchCollege(req, res) {
  const name = clean(req.query.name);
  if (!name) return res.json({ match: null, similar: [] });
  const match = await findCollegeByName(name);
  if (match) return res.json({ match: brief(match), similar: [] });
  const colleges = await College.find().select('name city key aliases').lean();
  res.json({ match: null, similar: similarColleges(collegeKey(name), colleges).slice(0, 3).map(brief) });
}

export async function createCollege(req, res) {
  const name = clean(req.body?.name);
  if (!name) throw new ApiError(400, 'College name is required');
  await assertNameFree(name);
  const college = await College.create({
    name,
    key: collegeKey(name),
    city: formatPlace(req.body?.city),
    contactPerson: clean(req.body?.contactPerson),
    contactPhone: clean(req.body?.contactPhone),
  });
  res.status(201).json(college);
}

export async function updateCollege(req, res) {
  const college = await loadCollege(req.params.id);
  if (req.body?.name !== undefined) {
    const name = clean(req.body.name);
    if (!name) throw new ApiError(400, 'College name is required');
    await assertNameFree(name, college._id);
    const key = collegeKey(name);
    // Keep the old spelling so imports that still use it land here.
    if (key !== college.key && !college.aliases.includes(college.key)) college.aliases.push(college.key);
    college.aliases = college.aliases.filter((a) => a !== key);
    college.name = name;
    college.key = key;
  }
  if (req.body?.city !== undefined) college.city = formatPlace(req.body.city);
  for (const f of ['contactPerson', 'contactPhone']) {
    if (req.body?.[f] !== undefined) college[f] = clean(req.body[f]);
  }
  await college.save();
  res.json(college);
}

/**
 * POST /colleges/:id/merge  { sources: [collegeId, …] }
 * Moves every student of the source colleges to this college, remembers their spellings
 * as aliases (so later imports land here) and deletes the sources.
 */
export async function mergeColleges(req, res) {
  const target = await loadCollege(req.params.id);
  const ids = [...new Set((Array.isArray(req.body?.sources) ? req.body.sources : []).map(String))]
    .filter((id) => id !== String(target._id));
  if (!ids.length) throw new ApiError(400, 'Pick at least one college to merge into this one');
  if (ids.some((id) => !mongoose.isValidObjectId(id))) throw new ApiError(400, 'Invalid college');
  const sources = await College.find({ _id: { $in: ids } }).lean();
  if (sources.length !== ids.length) throw new ApiError(404, 'One of the colleges no longer exists. Refresh and try again.');

  const moved = await Student.updateMany({ college: { $in: ids } }, { $set: { college: target._id } });

  const aliases = new Set(target.aliases);
  for (const s of sources) [s.key, collegeKey(s.name), ...(s.aliases || [])].forEach((k) => k && aliases.add(k));
  aliases.delete(target.key);
  await College.deleteMany({ _id: { $in: ids } }); // frees the unique keys before saving
  target.aliases = [...aliases];
  if (!target.city) target.city = sources.find((s) => s.city)?.city;
  if (!target.contactPerson) {
    const withContact = sources.find((s) => s.contactPerson);
    if (withContact) Object.assign(target, { contactPerson: withContact.contactPerson, contactPhone: withContact.contactPhone });
  }
  await target.save();

  res.json({ college: target, merged: sources.length, movedStudents: moved.modifiedCount });
}

/** DELETE /colleges/:id : only colleges without students. */
export async function deleteCollege(req, res) {
  const college = await loadCollege(req.params.id);
  const students = await Student.countDocuments({ college: college._id });
  if (students) {
    throw new ApiError(409, `${college.name} has ${students} student${students > 1 ? 's' : ''}. Merge it into the right college instead.`);
  }
  await college.deleteOne();
  res.json({ ok: true });
}
