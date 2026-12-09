import mongoose from 'mongoose';

const vivaQuestionSchema = new mongoose.Schema({
  question: { type: String, required: true },
  expectedAnswer: { type: String, default: '' },
  studentAnswer: { type: String, default: '' },
  evaluation: {
    score: { type: Number, default: null },
    maxScore: { type: Number, default: 10 },
    feedback: { type: String, default: '' },
    correctPoints: { type: [String], default: [] },
    missingPoints: { type: [String], default: [] },
    correctAnswer: { type: String, default: '' }
  }
});

const vivaSessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName: { type: String, required: true, trim: true },
    experiment: { type: String, required: true, trim: true, maxlength: 300 },
    language: { type: String, enum: ['en', 'ml'], default: 'en' },
    status: { type: String, enum: ['in_progress', 'completed'], default: 'in_progress' },
    questions: { type: [vivaQuestionSchema], default: [] },
    totalScore: { type: Number, default: 0 },
    maxScore: { type: Number, default: 0 },
    feedback: { type: String, default: '' }
  },
  { timestamps: true }
);

vivaSessionSchema.index({ userId: 1, createdAt: -1 });

export const VivaSession = mongoose.model('VivaSession', vivaSessionSchema);
