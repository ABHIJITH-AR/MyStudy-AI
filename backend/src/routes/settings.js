import express from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/http.js';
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

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({ settings: req.user.settings || {}, theme: req.user.theme });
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

export default router;
