import mongoose from 'mongoose';

const evaluationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    question: { type: String, required: true, maxlength: 5000 },
    referenceAnswer: { type: String, default: '', maxlength: 20000 },
    studentAnswer: { type: String, required: true, maxlength: 20000 },
    maxMarks: { type: Number, required: true, min: 1, max: 200 },
    result: {
      marksObtained: { type: Number, required: true },
      accuracy: { type: Number, required: true },
      correctPoints: { type: [String], default: [] },
      missingPoints: { type: [String], default: [] },
      mistakes: { type: [String], default: [] },
      suggestions: { type: [String], default: [] },
      idealAnswer: { type: String, default: '' }
    }
  },
  { timestamps: true }
);

evaluationSchema.index({ userId: 1, createdAt: -1 });

export const Evaluation = mongoose.model('Evaluation', evaluationSchema);
