import mongoose from 'mongoose';

const materialSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName: { type: String, default: '', trim: true, maxlength: 160 },
    moduleName: { type: String, default: '', trim: true, maxlength: 120 },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 1000 },
    kind: { type: String, enum: ['pdf', 'image', 'document', 'other'], default: 'other' },
    file: {
      fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
      fileName: { type: String, required: true },
      mime: { type: String, default: 'application/octet-stream' },
      size: { type: Number, default: 0 }
    },
    extractedText: { type: String, default: '', maxlength: 500000 },
    extractionStatus: { type: String, enum: ['none', 'done', 'failed'], default: 'none' }
  },
  { timestamps: true }
);

materialSchema.index({ userId: 1, subjectId: 1, createdAt: -1 });
materialSchema.index({ userId: 1, name: 'text' });

export const StudyMaterial = mongoose.model('StudyMaterial', materialSchema);
