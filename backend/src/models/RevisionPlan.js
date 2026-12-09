import mongoose from 'mongoose';

const revisionItemSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
  subjectName: { type: String, default: '' },
  moduleName: { type: String, default: '' },
  topics: { type: [String], default: [] },
  targetMinutes: { type: Number, default: 60 },
  status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
  completedAt: { type: Date, default: null }
});

const revisionPlanSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    examDate: { type: Date, required: true },
    dailyMinutes: { type: Number, default: 60, min: 15, max: 480 },
    subjectIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subject' }],
    items: { type: [revisionItemSchema], default: [] }
  },
  { timestamps: true }
);

export const RevisionPlan = mongoose.model('RevisionPlan', revisionPlanSchema);
