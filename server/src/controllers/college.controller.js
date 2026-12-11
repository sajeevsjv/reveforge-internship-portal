import { College } from '../models/College.js';
import { Student } from '../models/Student.js';
import { ApiError } from '../utils/ApiError.js';
import { clean, collegeKey, formatPlace } from '../utils/normalize.js';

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
  res.json({ items: colleges.map((c) => ({ ...c, stats: stats[String(c._id)] || { total: 0 } })) });
}

export async function createCollege(req, res) {
  const name = clean(req.body?.name);
  if (!name) throw new ApiError(400, 'College name is required');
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
  const update = {};
  if (req.body?.name !== undefined) {
    update.name = clean(req.body.name);
    if (!update.name) throw new ApiError(400, 'College name is required');
    update.key = collegeKey(update.name);
  }
  for (const f of ['city', 'contactPerson', 'contactPhone']) {
    if (req.body?.[f] !== undefined) update[f] = clean(req.body[f]);
  }
  const college = await College.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!college) throw new ApiError(404, 'College not found');
  res.json(college);
}
