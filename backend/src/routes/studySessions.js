import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { StudySession } from '../models/StudySession.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const sessionSchema = z.object({
  minutes: z.coerce.number().int().min(1, 'Add at least 1 minute.').max(1440),
  subjectId: z.string().nullable().optional().default(null),
  note: z.string().max(500).optional().default(''),
  date: z.coerce.date().optional()
});

router.post(
  '/',
  validate(sessionSchema),
  asyncHandler(async (req, res) => {
    const { minutes, subjectId, note, date } = req.body;
    if (subjectId && !mongoose.isValidObjectId(subjectId)) {
      throw new ApiError(400, 'Invalid subject.', 'VALIDATION_ERROR');
    }
    const session = await StudySession.create({
      userId: req.user._id,
      minutes,
      subjectId: subjectId || null,
      note,
      date: date || new Date()
    });
    await logActivity(req.user._id, 'study', `Logged ${minutes} minutes of study.`);
    res.status(201).json({ session });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const sessions = await StudySession.find({ userId: req.user._id })
      .sort({ date: -1 })
      .limit(100)
      .lean();
    res.json({ sessions });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Session not found.', 'NOT_FOUND');
    const result = await StudySession.deleteOne({ _id: req.params.id, userId: req.user._id });
    if (result.deletedCount === 0) throw new ApiError(404, 'Session not found.', 'NOT_FOUND');
    res.json({ success: true });
  })
);

export default router;
