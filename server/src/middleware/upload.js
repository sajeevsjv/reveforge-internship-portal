import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

/** Accepts .csv and .xlsx (old .xls is not supported). */
export const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (_req, file, cb) => {
    if (/\.(csv|xlsx)$/i.test(file.originalname)) return cb(null, true);
    if (/\.xls$/i.test(file.originalname)) {
      return cb(new ApiError(400, 'Old .xls files are not supported. In Excel use "Save As → Excel Workbook (.xlsx)".'));
    }
    cb(new ApiError(400, 'Only .csv or .xlsx files are allowed.'));
  },
}).single('file');
