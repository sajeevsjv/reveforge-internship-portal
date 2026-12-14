import mongoose from 'mongoose';

const collegeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },       // "MES Ponnani College, Ponnani"
    key: { type: String, required: true, unique: true },      // normalized name for matching
    aliases: { type: [String], default: [], index: true },    // keys of other spellings merged into this college
    city: { type: String, trim: true },
    contactPerson: { type: String, trim: true },
    contactPhone: { type: String, trim: true },
  },
  { timestamps: true }
);

export const College = mongoose.model('College', collegeSchema);
