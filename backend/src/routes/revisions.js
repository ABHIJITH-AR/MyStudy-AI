import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { RevisionPlan } from '../models/RevisionPlan.js';
import { Subject } from '../models/Subject.js';
import { Notification } from '../models/Notification.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { buildRevisionSchedule } from '../services/revision.js';
import { dayKey, startOfDay } from '../utils/helpers.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const generateSchema = z.object({
  title: z.string().trim().max(160).optional().default(''),
  examDate: z.coerce.date(),
  dailyMinutes: z.coerce.number().int().min(15).max(480).optional().default(60),
  subjectIds: z.array(z.string()).min(1, 'Select at least one subject.')
});

const findPlan = async (userId, id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Revision plan not found.', 'NOT_FOUND');
  const plan = await RevisionPlan.findOne({ _id: id, userId });
  if (!plan) throw new ApiError(404, 'Revision plan not found.', 'NOT_FOUND');
  return plan;
};

router.get(
  '/plans',
  asyncHandler(async (req, res) => {
    const plans = await RevisionPlan.find({ userId: req.user._id }).sort({ examDate: 1, createdAt: -1 }).limit(50);
    res.json({ plans });
  })
);

router.post(
  '/generate',
  validate(generateSchema),
  asyncHandler(async (req, res) => {
    const { title, examDate, dailyMinutes, subjectIds } = req.body;

    const examDay = startOfDay(examDate);
    if (examDay < startOfDay(new Date())) {
      throw new ApiError(400, 'The examination date cannot be in the past.', 'VALIDATION_ERROR');
    }

    const validIds = subjectIds.filter((id) => mongoose.isValidObjectId(id));
    const subjects = await Subject.find({ _id: { $in: validIds }, userId: req.user._id });
    if (subjects.length === 0) throw new ApiError(400, 'No matching subjects found. Add subjects first.', 'VALIDATION_ERROR');

    const items = buildRevisionSchedule({ subjects, examDate: examDay, dailyMinutes });
    const defaultTitle =
      subjects.length === 1
        ? `${subjects[0].name} revision plan`
        : `${subjects.slice(0, 2).map((s) => s.name).join(', ')}${subjects.length > 2 ? ' and more' : ''} revision plan`;

    const plan = await RevisionPlan.create({
      userId: req.user._id,
      title: title || defaultTitle,
      examDate: examDay,
      dailyMinutes,
      subjectIds: subjects.map((subject) => subject._id),
      items
    });

    await Promise.all([
      Notification.create({
        userId: req.user._id,
        title: 'Revision plan created',
        message: `"${plan.title}" is scheduled with ${items.length} study target${items.length === 1 ? '' : 's'} before ${examDay.toLocaleDateString()}.`,
        type: 'revision'
      }),
      logActivity(req.user._id, 'revision', `Created revision plan "${plan.title}".`, { planId: plan._id })
    ]);

    res.status(201).json({ plan });
  })
);

router.get(
  '/plans/:id',
  asyncHandler(async (req, res) => {
    const plan = await findPlan(req.user._id, req.params.id);
    res.json({ plan });
  })
);

router.patch(
  '/plans/:id',
  validate(z.object({ title: z.string().trim().min(1).max(160).optional(), dailyMinutes: z.coerce.number().int().min(15).max(480).optional() })),
  asyncHandler(async (req, res) => {
    const plan = await findPlan(req.user._id, req.params.id);
    if (req.body.title !== undefined) plan.title = req.body.title;
    if (req.body.dailyMinutes !== undefined) plan.dailyMinutes = req.body.dailyMinutes;
    await plan.save();
    res.json({ plan });
  })
);

router.delete(
  '/plans/:id',
  asyncHandler(async (req, res) => {
    const plan = await findPlan(req.user._id, req.params.id);
    await RevisionPlan.deleteOne({ _id: plan._id, userId: req.user._id });
    res.json({ success: true });
  })
);

router.patch(
  '/plans/:id/items/:itemId',
  validate(z.object({ status: z.enum(['pending', 'completed']) })),
  asyncHandler(async (req, res) => {
    const plan = await findPlan(req.user._id, req.params.id);
    if (!mongoose.isValidObjectId(req.params.itemId)) throw new ApiError(404, 'Revision item not found.', 'NOT_FOUND');
    const item = plan.items.id(req.params.itemId);
    if (!item) throw new ApiError(404, 'Revision item not found.', 'NOT_FOUND');

    item.status = req.body.status;
    item.completedAt = req.body.status === 'completed' ? new Date() : null;
    await plan.save();

    if (req.body.status === 'completed' && plan.items.every((entry) => entry.status === 'completed')) {
      await Notification.create({
        userId: req.user._id,
        title: 'Revision plan completed',
        message: `You completed every target in "${plan.title}". Great work!`,
        type: 'revision'
      });
      await logActivity(req.user._id, 'revision', `Completed revision plan "${plan.title}".`, { planId: plan._id });
    }

    res.json({ plan });
  })
);

router.get(
  '/today',
  asyncHandler(async (req, res) => {
    const today = startOfDay(new Date());
    const plans = await RevisionPlan.find({ userId: req.user._id }).lean();
    const items = [];
    plans.forEach((plan) => {
      (plan.items || []).forEach((item) => {
        if (dayKey(item.date) !== dayKey(today)) return;
        items.push({
          id: String(item._id),
          planId: String(plan._id),
          planTitle: plan.title,
          subjectName: item.subjectName,
          moduleName: item.moduleName,
          topics: item.topics,
          targetMinutes: item.targetMinutes,
          status: item.status
        });
      });
    });
    res.json({ date: dayKey(today), items });
  })
);

export default router;
