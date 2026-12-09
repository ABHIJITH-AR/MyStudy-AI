import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const handler = (req, res) => {
  res.status(429).json({
    message: 'Too many requests. Please slow down and try again shortly.',
    code: 'RATE_LIMITED'
  });
};

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler
});

export const publicFormLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.AI_RATE_LIMIT_PER_HOUR,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || req.ip),
  validate: false,
  handler
});
