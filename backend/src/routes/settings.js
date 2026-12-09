import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { publicUser } from '../utils/helpers.js';
import { logActivity } from '../services/activity.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();
router.use(requireAuth);

const settingsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  settings: z
    .object({
      language: z.enum(['en', 'ml']).optional(),
      aiLanguage: z.enum(['en', 'ml']).optional(),
      aiLength: z.enum(['short', 'detailed', 'exam']).optional(),
      reminders: z
        .object({
          study: z.boolean().optional(),
          revision: z.boolean().optional(),
          planner: z.boolean().optional()
        })
        .optional()
    })
    .optional()
});

const pinSchema = z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits.');

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({ settings: req.user.settings || {}, theme: req.user.theme, appLock: publicUser(req.user).appLock });
  })
);

router.patch(
  '/',
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const updates = {};
    if (req.body.theme) updates.theme = req.body.theme;
    if (req.body.settings) {
      for (const [key, value] of Object.entries(req.body.settings)) {
        if (key === 'reminders' && value) {
          for (const [reminderKey, reminderValue] of Object.entries(value)) {
            updates[`settings.reminders.${reminderKey}`] = reminderValue;
          }
        } else {
          updates[`settings.${key}`] = value;
        }
      }
    }
    const user = await User.findByIdAndUpdate(req.user._id, { $set: updates }, { new: true });
    res.json({ settings: user.settings, theme: user.theme });
  })
);

router.post(
  '/app-lock',
  validate(z.object({ pin: pinSchema, lockAfterMinutes: z.coerce.number().int().min(0).max(120).optional().default(5) })),
  asyncHandler(async (req, res) => {
    const pinHash = await bcrypt.hash(req.body.pin, 10);
    await User.updateOne(
      { _id: req.user._id },
      { $set: { 'appLock.enabled': true, 'appLock.pinHash': pinHash, 'appLock.lockAfterMinutes': req.body.lockAfterMinutes } }
    );
    await logActivity(req.user._id, 'account', 'Enabled app lock.');
    res.json({ appLock: { enabled: true, lockAfterMinutes: req.body.lockAfterMinutes } });
  })
);

router.patch(
  '/app-lock',
  validate(z.object({ enabled: z.boolean().optional(), lockAfterMinutes: z.coerce.number().int().min(0).max(120).optional() })),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+appLock.pinHash');
    if (!user) throw new ApiError(404, 'Account not found.', 'NOT_FOUND');
    if (req.body.enabled === true && !user.appLock?.pinHash) {
      throw new ApiError(400, 'Set a PIN before enabling app lock.', 'APP_LOCK_PIN_REQUIRED');
    }
    if (req.body.enabled !== undefined) user.appLock.enabled = req.body.enabled;
    if (req.body.lockAfterMinutes !== undefined) user.appLock.lockAfterMinutes = req.body.lockAfterMinutes;
    await user.save();
    res.json({ appLock: { enabled: user.appLock.enabled, lockAfterMinutes: user.appLock.lockAfterMinutes } });
  })
);

router.post(
  '/app-lock/verify',
  validate(z.object({ pin: pinSchema })),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+appLock.pinHash');
    if (!user?.appLock?.pinHash) throw new ApiError(400, 'App lock is not set up.', 'APP_LOCK_NOT_SET');
    const valid = await bcrypt.compare(req.body.pin, user.appLock.pinHash);
    if (!valid) throw new ApiError(401, 'Incorrect PIN.', 'APP_LOCK_INVALID_PIN');
    res.json({ success: true });
  })
);

router.delete(
  '/app-lock',
  validate(z.object({ pin: pinSchema })),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+appLock.pinHash');
    if (!user?.appLock?.pinHash) return res.json({ success: true });
    const valid = await bcrypt.compare(req.body.pin, user.appLock.pinHash);
    if (!valid) throw new ApiError(401, 'Incorrect PIN.', 'APP_LOCK_INVALID_PIN');
    user.appLock.enabled = false;
    user.appLock.pinHash = null;
    user.appLock.pinSalt = null;
    await user.save();
    await logActivity(req.user._id, 'account', 'Disabled app lock.');
    res.json({ success: true, appLock: { enabled: false, lockAfterMinutes: user.appLock.lockAfterMinutes } });
  })
);

export default router;
