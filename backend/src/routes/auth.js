import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { Notification } from '../models/Notification.js';
import { env, mailConfigured, emailVerificationRequired } from '../config/env.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimits.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { sha256, randomToken, signAccessToken, refreshExpiryDate } from '../utils/tokens.js';
import { publicUser } from '../utils/helpers.js';
import { sendVerificationEmail, sendPasswordResetEmail } from '../services/mailer.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();

// Only the routes that can be brute-forced or used to send email are rate limited.
// /me and /refresh run on every page load, so limiting them locks out shared networks
// (for example a whole college on one IP).

const passwordRule = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password is too long.')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.');

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Please enter your full name.').max(80),
    email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
    phone: z
      .string()
      .trim()
      .min(7, 'Enter a valid mobile number.')
      .max(20)
      .regex(/^[+0-9\s-]+$/, 'Enter a valid mobile number.'),
    educationLevel: z.string().trim().min(2, 'Select your education level.').max(80),
    institution: z.string().trim().max(160).optional().default(''),
    password: passwordRule,
    confirmPassword: z.string()
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword']
  });

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
  rememberMe: z.boolean().optional().default(false)
});

const emailSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.')
});

const tokenSchema = z.object({ token: z.string().min(10, 'Invalid verification link.') });

const resetSchema = z
  .object({
    token: z.string().min(10, 'Invalid reset link.'),
    password: passwordRule,
    confirmPassword: z.string()
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword']
  });

const cookieOptions = (expires) => ({
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'lax',
  path: '/api/auth',
  expires
});

const clearRefreshCookie = (res) => res.clearCookie('msai_rt', { path: '/api/auth' });

const resolveClientUrl = (req) => {
  const configured = String(env.CLIENT_URL || '').replace(/\/+$/, '');
  const isLocalDefault = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);
  if (configured && !isLocalDefault) return configured;

  const origin = String(req.headers.origin || '').trim();
  if (/^https?:\/\//i.test(origin)) return origin.replace(/\/+$/, '');

  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (host) return `${forwardedProto}://${host}`.replace(/\/+$/, '');

  return configured || 'http://localhost:5000';
};

const createSession = async (req, userId, rememberMe) => {
  const rawToken = randomToken(48);
  const expiresAt = refreshExpiryDate(rememberMe);
  await Session.create({
    userId,
    tokenHash: sha256(rawToken),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
    rememberMe,
    expiresAt
  });
  return { rawToken, expiresAt };
};

const issueSession = async (req, res, userId, rememberMe = false) => {
  const { rawToken, expiresAt } = await createSession(req, userId, rememberMe);
  res.cookie('msai_rt', rawToken, cookieOptions(expiresAt));
  return signAccessToken(userId);
};

router.get(
  '/config',
  asyncHandler(async (req, res) => {
    res.json({
      verificationRequired: emailVerificationRequired,
      mailConfigured
    });
  })
);

router.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, phone, educationLevel, institution, password } = req.body;

    const existing = await User.findOne({ email }).select('_id');
    if (existing) throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_TAKEN');

    const passwordHash = await bcrypt.hash(password, 12);

    if (emailVerificationRequired) {
      const rawToken = randomToken(32);
      const user = await User.create({
        name,
        email,
        phone,
        educationLevel,
        institution,
        passwordHash,
        emailVerified: false,
        verificationTokenHash: sha256(rawToken),
        verificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
      });
      const link = `${resolveClientUrl(req)}/verify-email.html?token=${rawToken}`;
      let mailSent = true;
      try {
        const result = await sendVerificationEmail(email, name, link);
        mailSent = result.sent;
      } catch {
        mailSent = false;
      }
      await logActivity(user._id, 'account', 'Account created. Email verification pending.');
      return res.status(201).json({
        requiresEmailVerification: true,
        email,
        mailSent,
        message: 'Account created. Please check your email to verify your address before signing in.'
      });
    }

    const user = await User.create({
      name,
      email,
      phone,
      educationLevel,
      institution,
      passwordHash,
      emailVerified: true
    });

    const accessToken = await issueSession(req, res, user._id, false);
    await Promise.all([
      logActivity(user._id, 'account', 'Joined MyStudy AI.'),
      Notification.create({
        userId: user._id,
        title: 'Welcome to MyStudy AI',
        message: 'Start by adding your first subject and creating a note. Your AI study assistant is ready whenever you are.',
        type: 'welcome'
      })
    ]);

    return res.status(201).json({ user: publicUser(user), accessToken });
  })
);

router.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password, rememberMe } = req.body;

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');

    if (emailVerificationRequired && !user.emailVerified) {
      throw new ApiError(403, 'Please verify your email address before signing in.', 'EMAIL_NOT_VERIFIED');
    }

    const accessToken = await issueSession(req, res, user._id, Boolean(rememberMe));
    await logActivity(user._id, 'account', 'Signed in.');
    return res.json({ user: publicUser(user), accessToken });
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const rawToken = req.cookies?.msai_rt;
    if (!rawToken) throw new ApiError(401, 'No active session.', 'AUTH_REQUIRED');

    const session = await Session.findOne({ tokenHash: sha256(rawToken) });
    if (!session || session.expiresAt <= new Date()) {
      clearRefreshCookie(res);
      throw new ApiError(401, 'Your session has expired. Please sign in again.', 'INVALID_TOKEN');
    }

    const user = await User.findById(session.userId).select(
      'name email phone educationLevel institution emailVerified theme settings backupSettings createdAt'
    );
    if (!user) {
      await Session.deleteOne({ _id: session._id });
      clearRefreshCookie(res);
      throw new ApiError(401, 'Account not found.', 'AUTH_REQUIRED');
    }

    await Session.deleteOne({ _id: session._id });
    const accessToken = await issueSession(req, res, user._id, session.rememberMe);

    return res.json({ user: publicUser(user), accessToken });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const rawToken = req.cookies?.msai_rt;
    if (rawToken) await Session.deleteOne({ tokenHash: sha256(rawToken) });
    clearRefreshCookie(res);
    res.json({ success: true });
  })
);

router.post(
  '/logout-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    await Session.deleteMany({ userId: req.user._id });
    clearRefreshCookie(res);
    res.json({ success: true });
  })
);

router.post(
  '/verify-email',
  authLimiter,
  validate(tokenSchema),
  asyncHandler(async (req, res) => {
    const tokenHash = sha256(req.body.token);
    const user = await User.findOne({
      verificationTokenHash: tokenHash,
      verificationExpiresAt: { $gt: new Date() }
    }).select('+verificationTokenHash +verificationExpiresAt');

    if (!user) {
      throw new ApiError(400, 'This verification link is invalid or has expired.', 'INVALID_TOKEN');
    }

    user.emailVerified = true;
    user.verificationTokenHash = undefined;
    user.verificationExpiresAt = undefined;
    await user.save();

    await logActivity(user._id, 'account', 'Email address verified.');
    return res.json({ success: true, message: 'Email verified. You can now sign in.' });
  })
);

router.post(
  '/resend-verification',
  authLimiter,
  validate(emailSchema),
  asyncHandler(async (req, res) => {
    if (!mailConfigured && env.isProd) {
      throw new ApiError(503, 'Email service is not configured. Please contact support.', 'MAIL_NOT_CONFIGURED');
    }
    const user = await User.findOne({ email: req.body.email });
    const genericResponse = {
      message: 'If the account exists and is not verified, a verification email has been sent.'
    };

    if (!user || user.emailVerified) return res.json(genericResponse);

    const rawToken = randomToken(32);
    user.verificationTokenHash = sha256(rawToken);
    user.verificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();

    const link = `${resolveClientUrl(req)}/verify-email.html?token=${rawToken}`;
    try {
      const result = await sendVerificationEmail(user.email, user.name, link);
      if (!result.sent) {
        if (!env.isProd) {
          // eslint-disable-next-line no-console
          console.log(`[auth] SMTP not configured. Verification link: ${link}`);
          return res.json({ ...genericResponse, devVerificationUrl: link });
        }
        throw new ApiError(503, 'Email service is not configured. Please contact support.', 'MAIL_NOT_CONFIGURED');
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      // eslint-disable-next-line no-console
      console.error('[auth] Verification email failed:', error.message);
      if (!env.isProd) {
        // eslint-disable-next-line no-console
        console.log(`[auth] Verification link (email failed): ${link}`);
        return res.json({ ...genericResponse, devVerificationUrl: link });
      }
      throw new ApiError(503, 'Could not send the verification email. Please try again later.', 'MAIL_SEND_FAILED');
    }
    return res.json(genericResponse);
  })
);

router.post(
  '/forgot-password',
  authLimiter,
  validate(emailSchema),
  asyncHandler(async (req, res) => {
    if (!mailConfigured && env.isProd) {
      throw new ApiError(503, 'Email service is not configured. Please contact support.', 'MAIL_NOT_CONFIGURED');
    }
    const user = await User.findOne({ email: req.body.email });
    const genericResponse = {
      message: 'If an account exists for that email, a password reset link has been sent.'
    };
    if (!user) return res.json(genericResponse);

    const rawToken = randomToken(32);
    user.resetTokenHash = sha256(rawToken);
    user.resetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();

    const link = `${resolveClientUrl(req)}/reset-password.html?token=${rawToken}`;
    try {
      const result = await sendPasswordResetEmail(user.email, user.name, link);
      if (!result.sent) {
        if (!env.isProd) {
          // eslint-disable-next-line no-console
          console.log(`[auth] SMTP not configured. Password reset link: ${link}`);
          return res.json({ ...genericResponse, devResetUrl: link });
        }
        throw new ApiError(503, 'Email service is not configured. Please contact support.', 'MAIL_NOT_CONFIGURED');
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      // eslint-disable-next-line no-console
      console.error('[auth] Password reset email failed:', error.message);
      if (!env.isProd) {
        // eslint-disable-next-line no-console
        console.log(`[auth] Password reset link (email failed): ${link}`);
        return res.json({ ...genericResponse, devResetUrl: link });
      }
      throw new ApiError(503, 'Could not send the reset email. Please try again later.', 'MAIL_SEND_FAILED');
    }
    return res.json(genericResponse);
  })
);

router.post(
  '/reset-password',
  authLimiter,
  validate(resetSchema),
  asyncHandler(async (req, res) => {
    const tokenHash = sha256(req.body.token);
    const user = await User.findOne({
      resetTokenHash: tokenHash,
      resetExpiresAt: { $gt: new Date() }
    }).select('+resetTokenHash +resetExpiresAt +passwordHash');

    if (!user) throw new ApiError(400, 'This reset link is invalid or has expired.', 'INVALID_TOKEN');

    user.passwordHash = await bcrypt.hash(req.body.password, 12);
    user.resetTokenHash = undefined;
    user.resetExpiresAt = undefined;
    await user.save();

    await Session.deleteMany({ userId: user._id });
    await logActivity(user._id, 'account', 'Password reset completed.');
    return res.json({ success: true, message: 'Password updated. Please sign in with your new password.' });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: publicUser(req.user) });
  })
);

export default router;
