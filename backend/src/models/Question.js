import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    moduleName: { type: String, default: '', trim: true, maxlength: 160 },
    type: { type: String, enum: ['mcq', 'short', 'descriptive', 'numerical'], default: 'short' },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    question: { type: String, required: true, maxlength: 5000 },
    options: { type: [String], default: [] },
    answer: { type: String, default: '', maxlength: 20000 },
    marks: { type: Number, default: 3, min: 1, max: 100 },
    source: { type: String, enum: ['manual', 'ai'], default: 'manual' },
    bookmarked: { type: Boolean, default: false },
    completed: { type: Boolean, default: false }
  },
  { timestamps: true }
);

questionSchema.index({ userId: 1, subjectId: 1, difficulty: 1, type: 1 });

export const Question = mongoose.model('Question', questionSchema);
