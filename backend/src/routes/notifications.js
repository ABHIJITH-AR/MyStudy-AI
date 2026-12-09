import express from 'express';
import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import { RevisionPlan } from '../models/RevisionPlan.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { dayKey, startOfDay } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const today = startOfDay();

    const reminderExists = await Notification.exists({
      userId,
      type: 'revision-reminder',
      createdAt: { $gte: today }
    });

    if (!reminderExists) {
      const plans = await RevisionPlan.find({ userId }).lean();
      const todayItems = [];
      plans.forEach((plan) => {
        (plan.items || []).forEach((item) => {
          if (item.status === 'pending' && dayKey(item.date) === dayKey(today)) {
            todayItems.push({ planTitle: plan.title, subjectName: item.subjectName, moduleName: item.moduleName });
          }
        });
      });
      if (todayItems.length > 0) {
        const subjectNames = [...new Set(todayItems.map((item) => item.subjectName))].slice(0, 3).join(', ');
        await Notification.create({
          userId,
          title: 'Revision scheduled for today',
          message: `${todayItems.length} revision target${todayItems.length === 1 ? '' : 's'} for ${subjectNames}. Open your revision planner to track progress.`,
          type: 'revision-reminder'
        });
      }
    }

    const [notifications, unread] = await Promise.all([
      Notification.find({ userId }).sort({ createdAt: -1 }).limit(30).lean(),
      Notification.countDocuments({ userId, read: false })
    ]);

    res.json({ notifications, unread });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Notification not found.', 'NOT_FOUND');
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { read: true } },
      { new: true }
    );
    if (!notification) throw new ApiError(404, 'Notification not found.', 'NOT_FOUND');
    res.json({ notification });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await Notification.updateMany({ userId: req.user._id, read: false }, { $set: { read: true } });
    res.json({ success: true });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Notification not found.', 'NOT_FOUND');
    await Notification.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.json({ success: true });
  })
);

export default router;
