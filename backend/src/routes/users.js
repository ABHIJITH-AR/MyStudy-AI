import express from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { sha256 } from '../utils/tokens.js';
import { publicUser } from '../utils/helpers.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name.').max(80).optional(),
  phone: z
    .string()
    .trim()
    .min(7, 'Enter a valid mobile number.')
    .max(20)
    .regex(/^[+0-9\s-]+$/, 'Enter a valid mobile number.')
    .optional(),
  educationLevel: z.string().trim().min(2).max(80).optional(),
  institution: z.string().trim().min(2).max(160).optional()
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
      .regex(/[0-9]/, 'Password must contain at least one number.'),
    confirmPassword: z.string()
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword']
  });

router.patch(
  '/profile',
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    const updates = req.body;
    if (Object.keys(updates).length === 0) throw new ApiError(400, 'No changes submitted.', 'NO_CHANGES');

    const user = await User.findByIdAndUpdate(req.user._id, { $set: updates }, { new: true, runValidators: true }).select(
      'name email phone educationLevel institution emailVerified theme backupSettings createdAt'
    );
    await logActivity(user._id, 'account', 'Profile updated.');
    res.json({ user: publicUser(user) });
  })
);

router.patch(
  '/password',
  validate(passwordSchema),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    const valid = await bcrypt.compare(req.body.currentPassword, user.passwordHash);
    if (!valid) throw new ApiError(400, 'Your current password is incorrect.', 'INVALID_PASSWORD');

    user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    await user.save();

    const currentHash = req.cookies?.msai_rt ? sha256(req.cookies.msai_rt) : null;
    await Session.deleteMany({ userId: user._id, ...(currentHash ? { tokenHash: { $ne: currentHash } } : {}) });

    await logActivity(user._id, 'account', 'Password changed.');
    res.json({ success: true, message: 'Password updated. Other devices have been signed out.' });
  })
);

router.patch(
  '/theme',
  validate(z.object({ theme: z.enum(['light', 'dark', 'system']) })),
  asyncHandler(async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $set: { theme: req.body.theme } });
    res.json({ success: true, theme: req.body.theme });
  })
);

router.patch(
  '/backup-settings',
  validate(z.object({ autoSync: z.boolean() })),
  asyncHandler(async (req, res) => {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { 'backupSettings.autoSync': req.body.autoSync } },
      { new: true }
    ).select('name email phone educationLevel institution emailVerified theme backupSettings createdAt');
    res.json({ user: publicUser(user) });
  })
);

router.get(
  '/sessions',
  asyncHandler(async (req, res) => {
    const sessions = await Session.find({ userId: req.user._id, expiresAt: { $gt: new Date() } })
      .select('tokenHash userAgent rememberMe expiresAt createdAt')
      .sort({ createdAt: -1 })
      .lean();

    const currentHash = req.cookies?.msai_rt ? sha256(req.cookies.msai_rt) : null;

    res.json({
      sessions: sessions.map((session) => ({
        id: String(session._id),
        userAgent: session.userAgent || 'Unknown device',
        rememberMe: session.rememberMe,
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
        current: currentHash === session.tokenHash
      }))
    });
  })
);

router.delete(
  '/sessions/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Session not found.', 'NOT_FOUND');

    const session = await Session.findOne({ _id: req.params.id, userId: req.user._id });
    if (!session) throw new ApiError(404, 'Session not found.', 'NOT_FOUND');

    await Session.deleteOne({ _id: session._id });

    const currentHash = req.cookies?.msai_rt ? sha256(req.cookies.msai_rt) : null;
    if (currentHash && session.tokenHash === currentHash) {
      res.clearCookie('msai_rt', { path: '/api/auth' });
      return res.json({ success: true, currentRevoked: true });
    }
    return res.json({ success: true, currentRevoked: false });
  })
);

router.delete(
  '/sessions',
  asyncHandler(async (req, res) => {
    const currentHash = req.cookies?.msai_rt ? sha256(req.cookies.msai_rt) : null;
    await Session.deleteMany({ userId: req.user._id, ...(currentHash ? { tokenHash: { $ne: currentHash } } : {}) });
    res.json({ success: true, message: 'All other sessions have been signed out.' });
  })
);

export default router;
