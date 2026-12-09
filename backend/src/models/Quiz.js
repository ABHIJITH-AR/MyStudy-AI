import mongoose from 'mongoose';

const quizQuestionSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, maxlength: 2000 },
    type: { type: String, enum: ['mcq', 'truefalse', 'short'], default: 'mcq' },
    options: [{ type: String, maxlength: 400 }],
    correctAnswer: { type: String, default: '' },
    explanation: { type: String, default: '', maxlength: 3000 },
    topic: { type: String, default: '' },
    marks: { type: Number, default: 1, min: 1, max: 20 }
  },
  { _id: true }
);

const attemptSchema = new mongoose.Schema(
  {
    answers: [{ questionId: mongoose.Schema.Types.ObjectId, answer: { type: String, default: '' }, correct: Boolean, awarded: Number }],
    score: { type: Number, default: 0 },
    maxScore: { type: Number, default: 0 },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const quizSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName: { type: String, default: '', trim: true },
    moduleName: { type: String, default: '', trim: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard', 'mixed'], default: 'medium' },
    language: { type: String, enum: ['en', 'ml'], default: 'en' },
    source: { type: String, enum: ['ai', 'manual'], default: 'ai' },
    timeLimitMinutes: { type: Number, default: 0, min: 0, max: 180 },
    questions: [quizQuestionSchema],
    attempts: [attemptSchema]
  },
  { timestamps: true }
);

quizSchema.index({ userId: 1, createdAt: -1 });

export const Quiz = mongoose.model('Quiz', quizSchema);
