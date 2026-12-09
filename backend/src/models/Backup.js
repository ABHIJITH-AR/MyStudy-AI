import mongoose from 'mongoose';

const backupSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    counts: {
      subjects: { type: Number, default: 0 },
      notes: { type: Number, default: 0 },
      tasks: { type: Number, default: 0 },
      questions: { type: Number, default: 0 }
    },
    sizeBytes: { type: Number, default: 0 }
  },
  { timestamps: true }
);

backupSchema.index({ userId: 1, createdAt: -1 });

export const Backup = mongoose.model('Backup', backupSchema);
