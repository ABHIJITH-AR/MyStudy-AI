import mongoose from 'mongoose';

const assignmentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName: { type: String, required: true, trim: true },
    topic: { type: String, required: true, trim: true, maxlength: 300 },
    type: { type: String, default: 'Essay', trim: true },
    wordLimit: { type: Number, default: 1000 },
    academicLevel: { type: String, default: '', trim: true },
    content: {
      title: { type: String, default: '' },
      outline: { type: [String], default: [] },
      introduction: { type: String, default: '' },
      sections: {
        type: [{ heading: String, body: String }],
        default: []
      },
      conclusion: { type: String, default: '' },
      references: {
        type: [{ citation: String, note: String, aiGenerated: { type: Boolean, default: true } }],
        default: []
      }
    }
  },
  { timestamps: true }
);

assignmentSchema.index({ userId: 1, createdAt: -1 });

export const Assignment = mongoose.model('Assignment', assignmentSchema);
