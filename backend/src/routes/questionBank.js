import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Question } from '../models/Question.js';
import { Subject } from '../models/Subject.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { escapeRegex } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth);

const questionSchema = z.object({
  subjectId: z.string().nullable().optional().default(null),
  moduleName: z.string().trim().max(160).optional().default(''),
  type: z.enum(['mcq', 'short', 'descriptive', 'numerical']).optional().default('short'),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
  question: z.string().trim().min(3, 'Enter the question.').max(5000),
  options: z.array(z.string().trim().max(500)).optional().default([]),
  answer: z.string().max(20000).optional().default(''),
  marks: z.coerce.number().int().min(1).max(100).optional().default(3),
  source: z.enum(['manual', 'ai']).optional().default('manual'),
  bookmarked: z.boolean().optional().default(false),
  completed: z.boolean().optional().default(false)
});

const updateSchema = questionSchema.partial();

const ownedSubjectId = async (userId, value) => {
  if (!value) return null;
  if (!mongoose.isValidObjectId(value)) return null;
  const subject = await Subject.findOne({ _id: value, userId }).select('_id');
  return subject ? subject._id : null;
};

const findQuestion = async (userId, id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Question not found.', 'NOT_FOUND');
  const question = await Question.findOne({ _id: id, userId });
  if (!question) throw new ApiError(404, 'Question not found.', 'NOT_FOUND');
  return question;
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.subjectId && mongoose.isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    if (req.query.type) filter.type = req.query.type;
    if (req.query.difficulty) filter.difficulty = req.query.difficulty;
    if (req.query.moduleName) filter.moduleName = new RegExp(escapeRegex(req.query.moduleName), 'i');
    if (req.query.bookmarked === 'true') filter.bookmarked = true;
    if (req.query.completed === 'true') filter.completed = true;
    if (req.query.completed === 'false') filter.completed = false;
    if (req.query.q) {
      const regex = new RegExp(escapeRegex(req.query.q), 'i');
      filter.$or = [{ question: regex }, { answer: regex }, { moduleName: regex }];
    }

    const [questions, total, bookmarked, completed] = await Promise.all([
      Question.find(filter).sort({ updatedAt: -1 }).limit(500).lean(),
      Question.countDocuments(filter),
      Question.countDocuments({ userId: req.user._id, bookmarked: true }),
      Question.countDocuments({ userId: req.user._id, completed: true })
    ]);

    res.json({ questions, total, summary: { bookmarked, completed } });
  })
);

router.post(
  '/',
  validate(questionSchema),
  asyncHandler(async (req, res) => {
    const subjectId = await ownedSubjectId(req.user._id, req.body.subjectId);
    const question = await Question.create({ userId: req.user._id, ...req.body, subjectId });
    res.status(201).json({ question });
  })
);

router.patch(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const question = await findQuestion(req.user._id, req.params.id);
    const updates = { ...req.body };
    if ('subjectId' in updates) updates.subjectId = await ownedSubjectId(req.user._id, updates.subjectId);
    Object.assign(question, updates);
    await question.save();
    res.json({ question });
  })
);

router.patch(
  '/:id/bookmark',
  asyncHandler(async (req, res) => {
    const question = await findQuestion(req.user._id, req.params.id);
    question.bookmarked = !question.bookmarked;
    await question.save();
    res.json({ question });
  })
);

router.patch(
  '/:id/complete',
  asyncHandler(async (req, res) => {
    const question = await findQuestion(req.user._id, req.params.id);
    question.completed = !question.completed;
    await question.save();
    res.json({ question });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const question = await findQuestion(req.user._id, req.params.id);
    await Question.deleteOne({ _id: question._id, userId: req.user._id });
    res.json({ success: true });
  })
);

export default router;
