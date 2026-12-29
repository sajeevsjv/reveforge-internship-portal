import mongoose from 'mongoose';
import { EMAIL_RE } from '../utils/normalize.js';

const { Schema } = mongoose;

// assigned = added to an internship day (students are added only after they confirm).
export const STUDENT_STATUSES = ['eligible', 'assigned', 'completed', 'absent'];
// Students in these states can be added to an internship day (absent students get another chance).
export const ASSIGNABLE_STATUSES = ['eligible', 'absent'];

const roundSchema = new Schema(
  {
    marks: { type: Number, min: 0 },
    remarks: { type: String, trim: true },
    evaluatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    evaluatedAt: Date,
  },
  { _id: false }
);

// A student attends the internship only once, so it is embedded here.
const internshipSchema = new Schema(
  {
    day: { type: Schema.Types.ObjectId, ref: 'InternshipDay', required: true },
    assignedAt: Date,
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    attendance: { type: String, enum: ['pending', 'present', 'absent'], default: 'pending' },
    aptitude: roundSchema,
    gd: roundSchema,
    hr: roundSchema,
    total: Number,
    percentage: Number,
    overallRemarks: { type: String, trim: true },
  },
  { _id: false }
);

// Earlier internship days the student was absent for, before being added to another day.
const attemptSchema = new Schema(
  {
    day: { type: Schema.Types.ObjectId, ref: 'InternshipDay' },
    assignedAt: Date,
    outcome: { type: String, enum: ['absent'] },
    closedAt: Date,
  },
  { _id: false }
);

const studentSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: {
      type: String,
      required: true,
      unique: true, // one person = one phone, across all colleges
      match: [/^[6-9]\d{9}$/, 'Phone must be a valid 10-digit mobile number'],
    },
    email: { type: String, trim: true, lowercase: true, match: [EMAIL_RE, 'Invalid email'] }, // optional
    college: { type: Schema.Types.ObjectId, ref: 'College', required: true },
    course: { type: String, trim: true },                       // optional; BCA, B.Com, B.Sc Computer Science...
    department: { type: String, trim: true },                   // branch / subject
    year: { type: Number, min: 1, max: 6 },                     // current year of study
    yearOfPassing: { type: Number, min: 1990, max: 2100 },
    interestedIn: { type: String, trim: true },                 // Digital Marketing, MERN Stack...
    place: { type: String, trim: true },

    internshipStatus: { type: String, enum: STUDENT_STATUSES, default: 'eligible' },
    internship: { type: internshipSchema, default: null },  // current / final internship
    attemptHistory: { type: [attemptSchema], default: [] },

    importBatch: { type: Schema.Types.ObjectId, ref: 'ImportLog' },
  },
  { timestamps: true }
);

studentSchema.index({ internshipStatus: 1, college: 1, course: 1 });
studentSchema.index({ college: 1, course: 1, department: 1, year: 1 });
studentSchema.index({ interestedIn: 1 });
studentSchema.index({ email: 1 }, { sparse: true });
studentSchema.index({ 'internship.day': 1 });
studentSchema.index({ 'attemptHistory.day': 1 });
studentSchema.index({ 'internship.percentage': -1 });
studentSchema.index({ name: 1 });

export const Student = mongoose.model('Student', studentSchema);
