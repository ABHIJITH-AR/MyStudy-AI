import mongoose from 'mongoose';

const studySessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    minutes: { type: Number, required: true, min: 1, max: 1440 },
    note: { type: String, default: '', maxlength: 500 },
    date: { type: Date, required: true, default: () => new Date() }
  },
  { timestamps: true }
);

studySessionSchema.index({ userId: 1, date: 1 });

export const StudySession = mongoose.model('StudySession', studySessionSchema);
