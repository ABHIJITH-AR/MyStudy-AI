import mongoose from 'mongoose';

const diagramSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    topic: { type: String, required: true, trim: true, maxlength: 300 },
    type: { type: String, default: 'flowchart', trim: true },
    instructions: { type: String, default: '', maxlength: 2000 },
    title: { type: String, default: '' },
    mermaid: { type: String, required: true },
    explanation: { type: String, default: '' }
  },
  { timestamps: true }
);

diagramSchema.index({ userId: 1, createdAt: -1 });

export const Diagram = mongoose.model('Diagram', diagramSchema);
