import mongoose from 'mongoose';

const importLogSchema = new mongoose.Schema(
  {
    fileName: String,
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    totalRows: { type: Number, default: 0 },
    inserted: { type: Number, default: 0 },
    updated: { type: Number, default: 0 },
    unchanged: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    collegesCreated: { type: Number, default: 0 },
    errors: [{ row: Number, name: String, phone: String, reason: String, _id: false }],
    warnings: [{ row: Number, message: String, _id: false }],
  },
  { timestamps: true, suppressReservedKeysWarning: true }
);

export const ImportLog = mongoose.model('ImportLog', importLogSchema);
