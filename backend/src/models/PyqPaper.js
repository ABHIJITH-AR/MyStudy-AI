import mongoose from 'mongoose';

const pyqPaperSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName: { type: String, required: true, trim: true, maxlength: 160 },
    semester: { type: String, default: '', trim: true },
    year: { type: String, required: true, trim: true, maxlength: 10 },
    examName: { type: String, default: '', trim: true, maxlength: 160 },
    file: {
      // New uploads live in GridFS (fileId). storedName/path only exist on papers uploaded
      // before the move and are still served from disk when the file is present.
      fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
      fileName: { type: String, required: true },
      storedName: { type: String, default: '' },
      path: { type: String, default: '' },
      size: { type: Number, default: 0 },
      mime: { type: String, default: 'application/pdf' }
    }
  },
  { timestamps: true }
);

pyqPaperSchema.index({ userId: 1, createdAt: -1 });

export const PyqPaper = mongoose.model('PyqPaper', pyqPaperSchema);
