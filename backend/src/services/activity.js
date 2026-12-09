import { Activity } from '../models/Activity.js';

export const logActivity = async (userId, type, message, meta = {}) => {
  try {
    await Activity.create({ userId, type, message, meta });
  } catch {
    // activity logging must never break the main request
  }
};
