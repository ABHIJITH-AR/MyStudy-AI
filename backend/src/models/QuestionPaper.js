import mongoose from 'mongoose';

const paperQuestionSchema = new mongoose.Schema({
  number: { type: Number, required: true },
  type: { type: String, required: true },
  question: { type: String, required: true },
  options: { type: [String], default: [] },
  marks: { type: Number, required: true },
  answer: { type: String, default: '' }
});

const questionPaperSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName: { type: String, required: true, trim: true },
    title: { type: String, default: '' },
    semester: { type: String, default: '' },
    module: { type: String, default: 'All modules' },
    difficulty: { type: String, default: 'medium' },
    totalMarks: { type: Number, required: true },
    questionTypes: { type: [String], default: [] },
    instructions: { type: [String], default: [] },
    markDistribution: {
      type: [{ type: { type: String }, count: Number, marks: Number }],
      default: []
    },
    questions: { type: [paperQuestionSchema], default: [] }
  },
  { timestamps: true }
);

questionPaperSchema.index({ userId: 1, createdAt: -1 });

export const QuestionPaper = mongoose.model('QuestionPaper', questionPaperSchema);
