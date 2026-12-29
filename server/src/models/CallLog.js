import mongoose from 'mongoose';

const { Schema } = mongoose;

// Calls made to a student to ask whether they can attend a particular internship day.
export const CALL_STATUSES = ['answered', 'not_answered', 'busy', 'switched_off', 'wrong_number', 'call_back'];
// Only for answered calls: can the student come on that day?
export const AVAILABILITY = ['available', 'not_available', 'not_sure'];

const callLogSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    day: { type: Schema.Types.ObjectId, ref: 'InternshipDay', required: true },
    status: { type: String, enum: CALL_STATUSES, required: true },
    availability: { type: String, enum: AVAILABILITY },
    remarks: { type: String, trim: true, maxlength: 1000 },
    followUpAt: Date,
    followUpRemarks: { type: String, trim: true, maxlength: 1000 },
    calledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true } // createdAt = when the call was made
);

callLogSchema.index({ day: 1, student: 1, createdAt: -1 });
callLogSchema.index({ student: 1, createdAt: -1 });

export const CallLog = mongoose.model('CallLog', callLogSchema);
