import mongoose from 'mongoose';

const stickyNoteSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    title: { type: String, default: '', trim: true, maxlength: 120 },
    content: { type: String, default: '', maxlength: 5000 },
    color: { type: String, enum: ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'], default: 'yellow' },
    pinned: { type: Boolean, default: false },
    position: {
      x: { type: Number, default: 40 },
      y: { type: Number, default: 40 }
    },
    zIndex: { type: Number, default: 1 },
    images: [
      {
        fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
        fileName: { type: String, default: 'image' },
        mime: { type: String, default: 'image/jpeg' },
        size: { type: Number, default: 0 }
      }
    ],
    archived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

stickyNoteSchema.index({ userId: 1, archived: 1, pinned: -1, updatedAt: -1 });

export const StickyNote = mongoose.model('StickyNote', stickyNoteSchema);
