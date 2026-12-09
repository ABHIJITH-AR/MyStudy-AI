import dotenv from 'dotenv';

dotenv.config();

const bool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 5000),
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/mystudy_ai',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5000',
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || 'mystudy-dev-access-secret-change-me',
  ACCESS_TOKEN_TTL: process.env.ACCESS_TOKEN_TTL || '15m',
  REFRESH_DAYS: Number(process.env.REFRESH_DAYS || 7),
  REMEMBER_DAYS: Number(process.env.REMEMBER_DAYS || 30),
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT || 587),
  SMTP_SECURE: bool(process.env.SMTP_SECURE, false),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'MyStudy AI <no-reply@mystudy.ai>',
  UPLOAD_DIR: process.env.UPLOAD_DIR || 'uploads',
  MAX_UPLOAD_MB: Number(process.env.MAX_UPLOAD_MB ?? 0),
  AI_RATE_LIMIT_PER_HOUR: Number(process.env.AI_RATE_LIMIT_PER_HOUR || 40)
};

env.isProd = env.NODE_ENV === 'production';
env.isTest = env.NODE_ENV === 'test';

// Secrets that are public (they appear in this repository), so they must never sign real tokens.
const KNOWN_WEAK_SECRETS = new Set(['mystudy-dev-access-secret-change-me', 'replace-with-a-long-random-string']);
const MIN_SECRET_LENGTH = 32;

if (env.isProd) {
  const secret = process.env.JWT_ACCESS_SECRET || '';
  if (!secret || KNOWN_WEAK_SECRETS.has(secret) || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_ACCESS_SECRET must be set to a private random string of at least ${MIN_SECRET_LENGTH} characters in production.`
    );
  }
}

// How many reverse proxies sit in front of the app. Needed so req.ip (and therefore rate limiting)
// sees the real client address instead of the proxy. Accepts a number, true/false, or an Express
// "trust proxy" value such as "loopback". Defaults to one proxy hop in production, none otherwise.
const parseTrustProxy = (value) => {
  if (value === undefined || value === '') return env.isProd ? 1 : false;
  const lowered = String(value).trim().toLowerCase();
  if (['true', 'yes', 'on'].includes(lowered)) return true;
  if (['false', 'no', 'off', '0'].includes(lowered)) return false;
  if (/^\d+$/.test(lowered)) return Number(lowered);
  return String(value).trim();
};
env.TRUST_PROXY = parseTrustProxy(process.env.TRUST_PROXY);
export const aiConfigured = Boolean(env.GEMINI_API_KEY);
export const mailConfigured = Boolean(env.SMTP_HOST && env.SMTP_FROM && env.SMTP_USER && env.SMTP_PASS);
export const emailVerificationRequired = bool(process.env.EMAIL_VERIFICATION_REQUIRED, false) && mailConfigured;

if (bool(process.env.EMAIL_VERIFICATION_REQUIRED, false) && !mailConfigured) {
  // eslint-disable-next-line no-console
  console.warn('[env] EMAIL_VERIFICATION_REQUIRED is true but SMTP is not configured. Verification is disabled.');
}
