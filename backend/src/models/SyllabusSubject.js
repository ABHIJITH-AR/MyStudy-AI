import mongoose from 'mongoose';

const syllabusTopicSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 300 },
  completed: { type: Boolean, default: false },
  completedAt: { type: Date, default: null }
});

const syllabusModuleSchema = new mongoose.Schema({
  number: { type: String, default: '' },
  title: { type: String, required: true, trim: true, maxlength: 300 },
  topics: { type: [syllabusTopicSchema], default: [] }
});

const syllabusSubjectSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    scheme: { type: String, default: '2024', trim: true },
    branch: { type: String, default: 'CSE', trim: true },
    semester: { type: String, default: '', trim: true },
    code: { type: String, default: '', trim: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    modules: { type: [syllabusModuleSchema], default: [] },
    outcomes: { type: [String], default: [] },
    source: { type: String, enum: ['manual', 'ai-extracted', 'upload'], default: 'manual' },
    document: {
      fileName: { type: String, default: '' },
      path: { type: String, default: '' },
      size: { type: Number, default: 0 },
      uploadedAt: { type: Date, default: null }
    }
  },
  { timestamps: true }
);

syllabusSubjectSchema.index({ userId: 1, semester: 1, name: 1 });

export const SyllabusSubject = mongoose.model('SyllabusSubject', syllabusSubjectSchema);
