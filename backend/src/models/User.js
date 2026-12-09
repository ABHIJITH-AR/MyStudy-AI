import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    educationLevel: { type: String, required: true, trim: true, maxlength: 80 },
    institution: { type: String, default: '', trim: true, maxlength: 160 },
    passwordHash: { type: String, required: true, select: false },
    emailVerified: { type: Boolean, default: false },
    verificationTokenHash: { type: String, select: false },
    verificationExpiresAt: { type: Date, select: false },
    resetTokenHash: { type: String, select: false },
    resetExpiresAt: { type: Date, select: false },
    theme: { type: String, enum: ['light', 'dark', 'system'], default: 'dark' },
    settings: {
      language: { type: String, enum: ['en', 'ml'], default: 'en' },
      aiLanguage: { type: String, enum: ['en', 'ml'], default: 'en' },
      aiLength: { type: String, enum: ['short', 'detailed', 'exam'], default: 'detailed' },
      reminders: {
        study: { type: Boolean, default: true },
        revision: { type: Boolean, default: true },
        planner: { type: Boolean, default: true }
      }
    },
    appLock: {
      enabled: { type: Boolean, default: false },
      pinHash: { type: String, default: null, select: false },
      pinSalt: { type: String, default: null, select: false },
      lockAfterMinutes: { type: Number, default: 5, min: 0, max: 120 }
    },
    backupSettings: {
      autoSync: { type: Boolean, default: true },
      lastSyncedAt: { type: Date, default: null },
      lastSyncError: { type: String, default: null }
    }
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
