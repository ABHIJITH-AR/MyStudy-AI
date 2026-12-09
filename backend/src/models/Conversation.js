import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, default: '', maxlength: 50000 },
    mode: { type: String, default: 'default' },
    attachment: {
      fileName: { type: String, maxlength: 260 },
      mime: { type: String, maxlength: 120 },
      size: { type: Number },
      kind: { type: String, enum: ['image', 'pdf'] }
    },
    createdAt: { type: Date, default: () => new Date() }
  },
  { _id: false }
);

const conversationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, default: 'New chat', trim: true, maxlength: 160 },
    language: { type: String, enum: ['en', 'ml'], default: 'en' },
    messages: { type: [messageSchema], default: [] }
  },
  { timestamps: true }
);

conversationSchema.index({ userId: 1, updatedAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);
