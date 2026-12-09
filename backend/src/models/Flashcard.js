import mongoose from 'mongoose';

const flashcardSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName: { type: String, default: '', trim: true },
    moduleName: { type: String, default: '', trim: true },
    front: { type: String, required: true, trim: true, maxlength: 2000 },
    back: { type: String, required: true, trim: true, maxlength: 4000 },
    source: { type: String, enum: ['ai', 'manual'], default: 'manual' },
    status: { type: String, enum: ['new', 'known', 'review'], default: 'new' },
    reviewCount: { type: Number, default: 0 },
    correctStreak: { type: Number, default: 0 },
    lastReviewedAt: { type: Date, default: null },
    nextReviewAt: { type: Date, default: () => new Date() }
  },
  { timestamps: true }
);

flashcardSchema.index({ userId: 1, nextReviewAt: 1 });
flashcardSchema.index({ userId: 1, subjectId: 1 });

export const Flashcard = mongoose.model('Flashcard', flashcardSchema);
