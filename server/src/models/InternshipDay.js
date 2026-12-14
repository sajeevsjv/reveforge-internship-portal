import mongoose from 'mongoose';

const { Schema } = mongoose;

// One weekly one-day internship at the office (venue comes from config, not stored).
const internshipDaySchema = new Schema(
  {
    date: { type: Date, required: true, unique: true },
    title: { type: String, trim: true }, // auto: "Internship – 18 Dec 2026"
    capacity: { type: Number, required: true, min: 1 },
    maxMarks: {
      aptitude: { type: Number, default: 50, min: 1 },
      gd: { type: Number, default: 25, min: 1 },
      hr: { type: Number, default: 25, min: 1 },
    },
    evaluators: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    status: { type: String, enum: ['planned', 'ongoing', 'completed'], default: 'planned' },
    notes: { type: String, trim: true },
    // Remarks that apply to every student of the day, shown next to each student's own remarks.
    commonRemarks: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

/** Internships are named by their date. */
export const dayTitle = (date) =>
  `Internship – ${new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;

internshipDaySchema.pre('save', function () {
  if (this.isModified('date') || !this.title) this.title = dayTitle(this.date);
});

internshipDaySchema.virtual('totalMaxMarks').get(function () {
  const m = this.maxMarks || {};
  return (m.aptitude || 0) + (m.gd || 0) + (m.hr || 0);
});

internshipDaySchema.set('toJSON', { virtuals: true });

export const InternshipDay = mongoose.model('InternshipDay', internshipDaySchema);
