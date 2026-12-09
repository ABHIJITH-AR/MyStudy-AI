import mongoose from 'mongoose';

export const SUBJECT_COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'teal'];

const topicSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null }
  },
  { _id: true }
);

const moduleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 2000 },
    topics: { type: [topicSchema], default: [] }
  },
  { _id: true }
);

const subjectSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', maxlength: 3000 },
    semester: { type: String, default: '', trim: true, maxlength: 40 },
    color: { type: String, enum: SUBJECT_COLORS, default: 'blue' },
    modules: { type: [moduleSchema], default: [] }
  },
  { timestamps: true }
);

subjectSchema.index({ userId: 1, updatedAt: -1 });

export const Subject = mongoose.model('Subject', subjectSchema);
