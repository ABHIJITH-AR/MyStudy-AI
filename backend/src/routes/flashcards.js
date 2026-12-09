import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Flashcard } from '../models/Flashcard.js';
import { requireAuth } from '../middleware/auth.js';
import { generateJson } from '../services/gemini.js';
import { logActivity } from '../services/activity.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { addDays } from '../utils/helpers.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();
router.use(requireAuth);

const cardSchema = z.object({
  front: z.string().trim().min(2, 'Add the front of the card.').max(2000),
  back: z.string().trim().min(2, 'Add the back of the card.').max(4000),
  subjectId: z.string().nullable().optional().default(null),
  subjectName: z.string().trim().max(160).optional().default(''),
  moduleName: z.string().trim().max(120).optional().default('')
});

const generateSchema = z.object({
  subjectName: z.string().trim().min(2, 'Add a subject name.').max(160),
  moduleName: z.string().trim().max(120).optional().default(''),
  topic: z.string().trim().max(200).optional().default(''),
  numCards: z.coerce.number().int().min(4).max(20).default(10),
  language: z.enum(['en', 'ml']).default('en'),
  subjectId: z.string().nullable().optional().default(null)
});

const geminiCardSchema = {
  type: 'OBJECT',
  properties: {
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          front: { type: 'STRING' },
          back: { type: 'STRING' }
        },
        required: ['front', 'back']
      }
    }
  },
  required: ['cards']
};

const intervals = [1, 2, 4, 7, 14, 30];

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.subjectId && mongoose.isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    if (req.query.due === 'true') filter.nextReviewAt = { $lte: new Date() };
    if (req.query.status) filter.status = req.query.status;
    const cards = await Flashcard.find(filter).sort({ nextReviewAt: 1, createdAt: -1 }).limit(500).lean();
    const dueCount = await Flashcard.countDocuments({ userId: req.user._id, nextReviewAt: { $lte: new Date() } });
    res.json({ cards, dueCount });
  })
);

router.post(
  '/',
  validate(cardSchema),
  asyncHandler(async (req, res) => {
    const card = await Flashcard.create({
      userId: req.user._id,
      subjectId: req.body.subjectId && mongoose.isValidObjectId(req.body.subjectId) ? req.body.subjectId : null,
      subjectName: req.body.subjectName,
      moduleName: req.body.moduleName,
      front: req.body.front,
      back: req.body.back,
      source: 'manual'
    });
    res.status(201).json({ card });
  })
);

router.post(
  '/generate',
  validate(generateSchema),
  asyncHandler(async (req, res) => {
    const { subjectName, moduleName, topic, numCards, language, subjectId } = req.body;
    const languageLine =
      language === 'ml' ? 'Write both sides in Malayalam (Unicode); keep technical terms in English where needed.' : 'Write both sides in simple English.';
    const prompt = `Create ${numCards} high-quality revision flashcards for a university student.
Subject: ${subjectName}
${moduleName ? `Module: ${moduleName}` : ''}
${topic ? `Focus topic: ${topic}` : ''}
${languageLine}
Front: a single clear question, term, or prompt. Back: a concise but complete answer (max 70 words). Avoid duplicates, cover the most exam-relevant ideas.`;

    const generated = await generateJson({
      system: 'You are a meticulous university tutor who creates accurate revision flashcards. Reply with JSON only.',
      prompt,
      schema: geminiCardSchema,
      validator: z.object({ cards: z.array(z.object({ front: z.string().trim().min(2).max(2000), back: z.string().trim().min(2).max(4000) })).min(1).max(20) }),
      temperature: 0.5
    });

    const cards = await Flashcard.insertMany(
      generated.cards.map((card) => ({
        userId: req.user._id,
        subjectId: subjectId && mongoose.isValidObjectId(subjectId) ? subjectId : null,
        subjectName,
        moduleName,
        front: card.front,
        back: card.back,
        source: 'ai'
      }))
    );

    await logActivity(req.user._id, 'flashcard', `Generated ${cards.length} flashcards for ${subjectName}.`);
    res.status(201).json({ cards });
  })
);

router.patch(
  '/:id',
  validate(cardSchema.partial()),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Flashcard not found.', 'NOT_FOUND');
    const updates = { ...req.body };
    if ('subjectId' in updates && !mongoose.isValidObjectId(updates.subjectId)) updates.subjectId = null;
    const card = await Flashcard.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!card) throw new ApiError(404, 'Flashcard not found.', 'NOT_FOUND');
    res.json({ card });
  })
);

router.post(
  '/:id/review',
  validate(z.object({ result: z.enum(['known', 'review']) })),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Flashcard not found.', 'NOT_FOUND');
    const card = await Flashcard.findOne({ _id: req.params.id, userId: req.user._id });
    if (!card) throw new ApiError(404, 'Flashcard not found.', 'NOT_FOUND');

    card.reviewCount += 1;
    card.lastReviewedAt = new Date();
    if (req.body.result === 'known') {
      card.correctStreak += 1;
      card.status = card.correctStreak >= 3 ? 'known' : 'new';
      const days = intervals[Math.min(card.correctStreak, intervals.length) - 1] || 1;
      card.nextReviewAt = addDays(new Date(), days);
    } else {
      card.correctStreak = 0;
      card.status = 'review';
      card.nextReviewAt = new Date(Date.now() + 10 * 60 * 1000);
    }
    await card.save();
    res.json({ card, dueCount: await Flashcard.countDocuments({ userId: req.user._id, nextReviewAt: { $lte: new Date() } }) });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Flashcard not found.', 'NOT_FOUND');
    const result = await Flashcard.deleteOne({ _id: req.params.id, userId: req.user._id });
    if (!result.deletedCount) throw new ApiError(404, 'Flashcard not found.', 'NOT_FOUND');
    res.json({ success: true });
  })
);

export default router;
