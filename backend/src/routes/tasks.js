import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Task } from '../models/Task.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required.').max(200),
  dueDate: z.coerce.date().nullable().optional().default(null),
  type: z.enum(['custom', 'revision', 'study']).optional().default('custom'),
  subjectId: z.string().nullable().optional().default(null)
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  dueDate: z.coerce.date().nullable().optional(),
  completed: z.boolean().optional(),
  type: z.enum(['custom', 'revision', 'study']).optional(),
  subjectId: z.string().nullable().optional()
});

const getTask = async (userId, id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Task not found.', 'NOT_FOUND');
  const task = await Task.findOne({ _id: id, userId });
  if (!task) throw new ApiError(404, 'Task not found.', 'NOT_FOUND');
  return task;
};

const normalizeSubject = (value) => {
  if (!value) return null;
  if (!mongoose.isValidObjectId(value)) throw new ApiError(400, 'Invalid subject.', 'VALIDATION_ERROR');
  return value;
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.status === 'pending') filter.completed = false;
    if (req.query.status === 'completed') filter.completed = true;
    const tasks = await Task.find(filter).sort({ completed: 1, dueDate: 1, createdAt: -1 }).limit(300);
    res.json({ tasks });
  })
);

router.post(
  '/',
  validate(taskSchema),
  asyncHandler(async (req, res) => {
    const task = await Task.create({
      userId: req.user._id,
      ...req.body,
      subjectId: normalizeSubject(req.body.subjectId)
    });
    res.status(201).json({ task });
  })
);

router.patch(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const task = await getTask(req.user._id, req.params.id);
    const updates = { ...req.body };
    if ('subjectId' in updates) updates.subjectId = normalizeSubject(updates.subjectId);
    if (updates.completed !== undefined) {
      updates.completedAt = updates.completed ? new Date() : null;
    }
    Object.assign(task, updates);
    await task.save();
    if (updates.completed) await logActivity(req.user._id, 'task', `Completed task "${task.title}".`);
    res.json({ task });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const task = await getTask(req.user._id, req.params.id);
    await Task.deleteOne({ _id: task._id, userId: req.user._id });
    res.json({ success: true });
  })
);

export default router;
