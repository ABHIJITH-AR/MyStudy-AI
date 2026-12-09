import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Conversation } from '../models/Conversation.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimits.js';
import { chatUpload } from '../middleware/upload.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { generateText } from '../services/gemini.js';
import { chatSystemPrompt, buildChatPrompt } from '../services/aiPrompts.js';
import { extractPdfText } from '../services/syllabusPdf.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const findConversation = async (userId, id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Conversation not found.', 'NOT_FOUND');
  const conversation = await Conversation.findOne({ _id: id, userId });
  if (!conversation) throw new ApiError(404, 'Conversation not found.', 'NOT_FOUND');
  return conversation;
};

router.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const conversations = await Conversation.find({ userId: req.user._id })
      .select('title language updatedAt createdAt messages')
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();

    res.json({
      conversations: conversations.map((conversation) => ({
        id: String(conversation._id),
        title: conversation.title,
        language: conversation.language,
        updatedAt: conversation.updatedAt,
        createdAt: conversation.createdAt,
        messageCount: (conversation.messages || []).length,
        preview:
          (conversation.messages || []).length > 0
            ? (
                conversation.messages[conversation.messages.length - 1].content ||
                conversation.messages[conversation.messages.length - 1].attachment?.fileName ||
                ''
              ).slice(0, 120)
            : ''
      }))
    });
  })
);

router.post(
  '/conversations',
  validate(
    z.object({
      title: z.string().trim().max(160).optional().default('New chat'),
      language: z.enum(['en', 'ml']).optional().default('en')
    })
  ),
  asyncHandler(async (req, res) => {
    const conversation = await Conversation.create({
      userId: req.user._id,
      title: req.body.title || 'New chat',
      language: req.body.language || 'en',
      messages: []
    });
    res.status(201).json({ conversation });
  })
);

router.get(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const conversation = await findConversation(req.user._id, req.params.id);
    res.json({ conversation });
  })
);

router.patch(
  '/conversations/:id',
  validate(
    z.object({
      title: z.string().trim().min(1).max(160).optional(),
      language: z.enum(['en', 'ml']).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const conversation = await findConversation(req.user._id, req.params.id);
    if (req.body.title !== undefined) conversation.title = req.body.title;
    if (req.body.language !== undefined) conversation.language = req.body.language;
    await conversation.save();
    res.json({ conversation });
  })
);

router.delete(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const conversation = await findConversation(req.user._id, req.params.id);
    await Conversation.deleteOne({ _id: conversation._id, userId: req.user._id });
    res.json({ success: true });
  })
);

const MESSAGE_MODES = ['default', 'short', 'detailed', 'simplify', 'summarize', 'examples', 'numerical'];

router.post(
  '/conversations/:id/messages',
  aiLimiter,
  chatUpload.single('file'),
  asyncHandler(async (req, res) => {
    const conversation = await findConversation(req.user._id, req.params.id);

    const content = String(req.body?.content ?? '').trim();
    const mode = MESSAGE_MODES.includes(req.body?.mode) ? req.body.mode : 'default';
    const language = req.body?.language === 'ml' ? 'ml' : 'en';
    const file = req.file;

    if (!content && !file) throw new ApiError(400, 'Type a question or attach a PDF or image.', 'VALIDATION_ERROR');
    if (content.length > 8000) throw new ApiError(400, 'Your question is too long. Keep it under 8000 characters.', 'VALIDATION_ERROR');

    const recentMessages = conversation.messages.slice(-10).map((message) => ({
      role: message.role,
      content: message.content
    }));

    let question = content;
    let attachment = null;
    let images = [];
    let extractedText = '';

    if (file) {
      const kind = file.mimetype === 'application/pdf' ? 'pdf' : 'image';
      attachment = {
        fileName: file.originalname.slice(0, 260),
        mime: file.mimetype,
        size: file.size,
        kind
      };

      if (kind === 'image') {
        images = [{ mimeType: file.mimetype, data: file.buffer.toString('base64') }];
        if (!question) question = 'Explain what is shown in this image and point out anything a student should revise.';
      } else {
        try {
          const result = await extractPdfText(file.buffer);
          extractedText = String(result.text || '').trim();
        } catch {
          extractedText = '';
        }
        if (extractedText.length < 80) {
          // Image-only/scanned PDF: let the model read the pages directly.
          images = [{ mimeType: 'application/pdf', data: file.buffer.toString('base64') }];
        }
        if (!question) question = 'Summarise this PDF and list the key points a student should revise.';
      }
    }

    const prompt =
      buildChatPrompt({ message: question, mode, language, recentMessages }) +
      (extractedText
        ? `\n\nAttached PDF (${attachment.fileName}) — extracted text:\n"""\n${extractedText.slice(0, 60000)}\n"""\n`
        : '');

    const answer = await generateText({
      system: chatSystemPrompt(language),
      prompt,
      images,
      temperature: 0.5
    });

    const userMessage = {
      role: 'user',
      content,
      mode,
      ...(attachment ? { attachment } : {}),
      createdAt: new Date()
    };
    const assistantMessage = { role: 'assistant', content: answer, mode, createdAt: new Date() };

    conversation.messages.push(userMessage, assistantMessage);
    conversation.language = language;
    if (!conversation.title || conversation.title === 'New chat') {
      const titleSource = content || attachment?.fileName || 'Attached file';
      conversation.title = titleSource.replace(/\s+/g, ' ').slice(0, 60) || 'New chat';
    }
    await conversation.save();

    await logActivity(req.user._id, 'chat', attachment ? 'Asked the AI study assistant about an attachment.' : 'Asked the AI study assistant a question.', {
      conversationId: conversation._id
    });

    res.json({ conversation, userMessage, assistantMessage });
  })
);

export default router;
