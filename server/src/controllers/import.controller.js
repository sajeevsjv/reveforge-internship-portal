import { ImportLog } from '../models/ImportLog.js';
import { ApiError } from '../utils/ApiError.js';
import { previewImport, importStudents, FIELD_ALIASES, REQUIRED_FIELDS } from '../services/import.service.js';

const requireFile = (req) => {
  if (!req.file) throw new ApiError(400, 'Please choose a CSV or Excel (.xlsx) file');
  return req.file;
};

export async function preview(req, res) {
  const file = requireFile(req);
  const result = await previewImport(file.buffer, file.originalname);
  if (result.fatal) throw new ApiError(400, result.fatal, { mapping: result.mapping, headers: result.headers });
  res.json(result);
}

export async function commit(req, res) {
  const file = requireFile(req);
  const result = await importStudents(file.buffer, { fileName: file.originalname, userId: req.user._id });
  if (result.fatal) throw new ApiError(400, result.fatal);
  res.status(201).json(result);
}

export async function logs(_req, res) {
  const items = await ImportLog.find()
    .sort({ createdAt: -1 })
    .limit(50)
    .select('-errors -warnings')
    .populate('uploadedBy', 'name');
  res.json({ items });
}

export async function logDetail(req, res) {
  const log = await ImportLog.findById(req.params.id).populate('uploadedBy', 'name');
  if (!log) throw new ApiError(404, 'Import log not found');
  res.json(log);
}

export function template(_req, res) {
  const headers = ['Name', 'Phone', 'Email', 'College', 'Course', 'Branch', 'Year', 'Year of passing', 'Interested in', 'Place'];
  const sample = ['Anu Thomas', '9876543210', 'anu@example.com', 'MES Ponnani College, Ponnani', 'BCA', 'Computer Science', '3rd year', '2026', 'MERN Stack Development', 'Ponnani'];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="students-template.csv"');
  res.send(`\uFEFF${headers.join(',')}\n${sample.map((v) => (v.includes(',') ? `"${v}"` : v)).join(',')}\n`);
}

export function columns(_req, res) {
  res.json({ fields: FIELD_ALIASES, required: REQUIRED_FIELDS });
}
