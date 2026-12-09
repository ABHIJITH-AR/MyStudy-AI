import mongoose from 'mongoose';

export const NOTE_COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'orange'];

const noteSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    clientId: { type: String, default: null },
    title: { type: String, default: 'Untitled note', trim: true, maxlength: 200 },
    content: { type: String, default: '', maxlength: 200000 },
    folder: { type: String, default: '', trim: true, maxlength: 80 },
    moduleName: { type: String, default: '', trim: true, maxlength: 120 },
    color: { type: String, enum: NOTE_COLORS, default: 'yellow' },
    pinned: { type: Boolean, default: false },
    trashed: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    version: { type: Number, default: 1 }
  },
  { timestamps: true }
);

noteSchema.index({ userId: 1, updatedAt: -1 });
noteSchema.index({ userId: 1, trashed: 1, updatedAt: -1 });
noteSchema.index({ userId: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });

export const Note = mongoose.model('Note', noteSchema);
