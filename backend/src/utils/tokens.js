import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');

export const signAccessToken = (userId) =>
  jwt.sign({ sub: String(userId) }, env.JWT_ACCESS_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL });

export const verifyAccessToken = (token) => jwt.verify(token, env.JWT_ACCESS_SECRET);

export const refreshExpiryDate = (rememberMe) => {
  const days = rememberMe ? env.REMEMBER_DAYS : env.REFRESH_DAYS;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
};
