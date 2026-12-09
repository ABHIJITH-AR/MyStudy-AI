import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Subject, SUBJECT_COLORS } from '../models/Subject.js';
import { Note } from '../models/Note.js';
import { Question } from '../models/Question.js';
import { PyqPaper } from '../models/PyqPaper.js';
import { Task } from '../models/Task.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { subjectProgress } from '../utils/progress.js';
import { escapeRegex } from '../utils/helpers.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const baseSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required.').max(120),
  description: z.string().max(3000).optional().default(''),
  semester: z.string().max(40).optional().default(''),
  color: z.enum(SUBJECT_COLORS).optional().default('blue')
});

const updateSchema = baseSchema.partial();

const getSubject = async (userId, id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Subject not found.', 'NOT_FOUND');
  const subject = await Subject.findOne({ _id: id, userId });
  if (!subject) throw new ApiError(404, 'Subject not found.', 'NOT_FOUND');
  return subject;
};

const withMeta = (subject, extras = {}) => ({
  ...subject.toObject({ virtuals: false }),
  ...subjectProgress(subject),
  ...extras
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.q) filter.name = { $regex: escapeRegex(req.query.q), $options: 'i' };
    if (req.query.semester) filter.semester = req.query.semester;

    const subjects = await Subject.find(filter).sort({ updatedAt: -1 });
    res.json({ subjects: subjects.map((subject) => withMeta(subject)) });
  })
);

router.post(
  '/',
  validate(baseSchema),
  asyncHandler(async (req, res) => {
    const subject = await Subject.create({ userId: req.user._id, ...req.body });
    await logActivity(req.user._id, 'subject', `Added subject "${subject.name}".`, { subjectId: subject._id });
    res.status(201).json({ subject: withMeta(subject) });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    const [noteCount, questionCount] = await Promise.all([
      Note.countDocuments({ userId: req.user._id, subjectId: subject._id }),
      Question.countDocuments({ userId: req.user._id, subjectId: subject._id })
    ]);
    res.json({ subject: withMeta(subject, { noteCount, questionCount }) });
  })
);

router.patch(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    Object.assign(subject, req.body);
    await subject.save();
    await logActivity(req.user._id, 'subject', `Updated subject "${subject.name}".`, { subjectId: subject._id });
    res.json({ subject: withMeta(subject) });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    const { _id, name } = subject;

    await Promise.all([
      Subject.deleteOne({ _id, userId: req.user._id }),
      Note.updateMany({ userId: req.user._id, subjectId: _id }, { $set: { subjectId: null } }),
      Question.updateMany({ userId: req.user._id, subjectId: _id }, { $set: { subjectId: null } }),
      PyqPaper.updateMany({ userId: req.user._id, subjectId: _id }, { $set: { subjectId: null } }),
      Task.updateMany({ userId: req.user._id, subjectId: _id }, { $set: { subjectId: null } })
    ]);

    await logActivity(req.user._id, 'subject', `Deleted subject "${name}".`);
    res.json({ success: true });
  })
);

// Modules
router.post(
  '/:id/modules',
  validate(
    z.object({
      name: z.string().trim().min(1, 'Module name is required.').max(160),
      description: z.string().max(2000).optional().default('')
    })
  ),
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    subject.modules.push({ name: req.body.name, description: req.body.description, topics: [] });
    await subject.save();
    res.status(201).json({ subject: withMeta(subject) });
  })
);

router.patch(
  '/:id/modules/:moduleId',
  validate(
    z.object({
      name: z.string().trim().min(1).max(160).optional(),
      description: z.string().max(2000).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    if (!mongoose.isValidObjectId(req.params.moduleId)) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    const moduleItem = subject.modules.id(req.params.moduleId);
    if (!moduleItem) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    if (req.body.name !== undefined) moduleItem.name = req.body.name;
    if (req.body.description !== undefined) moduleItem.description = req.body.description;
    await subject.save();
    res.json({ subject: withMeta(subject) });
  })
);

router.delete(
  '/:id/modules/:moduleId',
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    if (!mongoose.isValidObjectId(req.params.moduleId)) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    const moduleItem = subject.modules.id(req.params.moduleId);
    if (!moduleItem) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    moduleItem.deleteOne();
    await subject.save();
    res.json({ subject: withMeta(subject) });
  })
);

// Topics
router.post(
  '/:id/modules/:moduleId/topics',
  validate(z.object({ title: z.string().trim().min(1, 'Topic title is required.').max(200) })),
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    if (!mongoose.isValidObjectId(req.params.moduleId)) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    const moduleItem = subject.modules.id(req.params.moduleId);
    if (!moduleItem) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    moduleItem.topics.push({ title: req.body.title, completed: false });
    await subject.save();
    res.status(201).json({ subject: withMeta(subject) });
  })
);

router.patch(
  '/:id/modules/:moduleId/topics/:topicId',
  validate(
    z.object({
      title: z.string().trim().min(1).max(200).optional(),
      completed: z.boolean().optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    if (!mongoose.isValidObjectId(req.params.moduleId)) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    const moduleItem = subject.modules.id(req.params.moduleId);
    if (!moduleItem) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    if (!mongoose.isValidObjectId(req.params.topicId)) throw new ApiError(404, 'Topic not found.', 'NOT_FOUND');
    const topic = moduleItem.topics.id(req.params.topicId);
    if (!topic) throw new ApiError(404, 'Topic not found.', 'NOT_FOUND');

    if (req.body.title !== undefined) topic.title = req.body.title;
    if (req.body.completed !== undefined) {
      topic.completed = req.body.completed;
      topic.completedAt = req.body.completed ? new Date() : null;
    }
    await subject.save();
    res.json({ subject: withMeta(subject) });
  })
);

router.delete(
  '/:id/modules/:moduleId/topics/:topicId',
  asyncHandler(async (req, res) => {
    const subject = await getSubject(req.user._id, req.params.id);
    if (!mongoose.isValidObjectId(req.params.moduleId)) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    const moduleItem = subject.modules.id(req.params.moduleId);
    if (!moduleItem) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');
    if (!mongoose.isValidObjectId(req.params.topicId)) throw new ApiError(404, 'Topic not found.', 'NOT_FOUND');
    const topic = moduleItem.topics.id(req.params.topicId);
    if (!topic) throw new ApiError(404, 'Topic not found.', 'NOT_FOUND');
    topic.deleteOne();
    await subject.save();
    res.json({ subject: withMeta(subject) });
  })
);

export default router;
