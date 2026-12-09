import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Task } from '../models/Task.js';
import { StudySession } from '../models/StudySession.js';
import { requireAuth } from '../middleware/auth.js';
import { logActivity } from '../services/activity.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { startOfDay, addDays, dayKey, lastNDays } from '../utils/helpers.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();
router.use(requireAuth);

const taskSchema = z.object({
  title: z.string().trim().min(2, 'Give the task a title.').max(200),
  notes: z.string().max(2000).optional().default(''),
  subjectId: z.string().nullable().optional().default(null),
  dueDate: z.string().nullable().optional().default(null),
  startTime: z.string().max(10).optional().default(''),
  endTime: z.string().max(10).optional().default(''),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  reminderAt: z.string().nullable().optional().default(null),
  type: z.enum(['custom', 'revision', 'study']).default('custom')
});

const parseDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const today = startOfDay();
    const weekAgo = addDays(today, -6);
    const [tasks, sessions] = await Promise.all([
      Task.find({ userId: req.user._id }).sort({ completed: 1, dueDate: 1, createdAt: -1 }).limit(300).lean(),
      StudySession.find({ userId: req.user._id, date: { $gte: weekAgo } }).sort({ date: -1 }).lean()
    ]);

    const enriched = tasks.map((task) => ({
      ...task,
      overdue: Boolean(task.dueDate && !task.completed && new Date(task.dueDate) < today)
    }));
    const pending = enriched.filter((task) => !task.completed);
    const todayTasks = pending.filter((task) => task.dueDate && dayKey(task.dueDate) === dayKey(today));
    const upcoming = pending.filter((task) => task.dueDate && new Date(task.dueDate) > addDays(today, 1));
    const overdue = pending.filter((task) => task.overdue);
    const noDate = pending.filter((task) => !task.dueDate);
    const completed = enriched.filter((task) => task.completed).slice(0, 30);

    const daily = lastNDays(7).map((day) => {
      const minutes = sessions
        .filter((session) => dayKey(session.date) === dayKey(day))
        .reduce((sum, session) => sum + session.minutes, 0);
      return { date: dayKey(day), minutes };
    });
    const minutesThisWeek = daily.reduce((sum, day) => sum + day.minutes, 0);
    const minutesToday = daily[daily.length - 1]?.minutes || 0;

    res.json({
      tasks: enriched,
      groups: { today: todayTasks, overdue, upcoming, noDate, completed },
      stats: {
        pending: pending.length,
        completedThisWeek: enriched.filter((task) => task.completed && task.completedAt && new Date(task.completedAt) >= weekAgo).length,
        minutesThisWeek,
        minutesToday,
        sessionsToday: sessions.filter((session) => dayKey(session.date) === dayKey(today)).length
      },
      week: daily,
      recentSessions: sessions.slice(0, 8)
    });
  })
);

router.post(
  '/tasks',
  validate(taskSchema),
  asyncHandler(async (req, res) => {
    const task = await Task.create({
      userId: req.user._id,
      title: req.body.title,
      notes: req.body.notes,
      subjectId: req.body.subjectId && mongoose.isValidObjectId(req.body.subjectId) ? req.body.subjectId : null,
      dueDate: parseDate(req.body.dueDate),
      startTime: req.body.startTime,
      endTime: req.body.endTime,
      priority: req.body.priority,
      reminderAt: parseDate(req.body.reminderAt),
      type: req.body.type
    });
    res.status(201).json({ task });
  })
);

router.patch(
  '/tasks/:id',
  validate(taskSchema.partial().extend({ completed: z.boolean().optional() })),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Task not found.', 'NOT_FOUND');
    const updates = { ...req.body };
    if ('dueDate' in updates) updates.dueDate = parseDate(updates.dueDate);
    if ('reminderAt' in updates) updates.reminderAt = parseDate(updates.reminderAt);
    if ('subjectId' in updates && !mongoose.isValidObjectId(updates.subjectId)) updates.subjectId = null;
    if ('completed' in updates) updates.completedAt = updates.completed ? new Date() : null;

    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!task) throw new ApiError(404, 'Task not found.', 'NOT_FOUND');
    res.json({ task });
  })
);

router.delete(
  '/tasks/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Task not found.', 'NOT_FOUND');
    const result = await Task.deleteOne({ _id: req.params.id, userId: req.user._id });
    if (!result.deletedCount) throw new ApiError(404, 'Task not found.', 'NOT_FOUND');
    res.json({ success: true });
  })
);

router.post(
  '/sessions',
  validate(
    z.object({
      minutes: z.coerce.number().int().min(1).max(600),
      subjectId: z.string().nullable().optional().default(null),
      note: z.string().max(500).optional().default(''),
      date: z.string().optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const date = parseDate(req.body.date) || new Date();
    const session = await StudySession.create({
      userId: req.user._id,
      subjectId: req.body.subjectId && mongoose.isValidObjectId(req.body.subjectId) ? req.body.subjectId : null,
      minutes: req.body.minutes,
      note: req.body.note,
      date
    });
    await logActivity(req.user._id, 'timer', `Logged a ${req.body.minutes}-minute study session.`);
    res.status(201).json({ session });
  })
);

export default router;
