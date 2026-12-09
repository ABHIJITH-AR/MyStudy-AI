import { User } from '../models/User.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { verifyAccessToken } from '../utils/tokens.js';

export const requireAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Authentication required.', 'AUTH_REQUIRED');

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new ApiError(401, 'Your session has expired. Please sign in again.', 'INVALID_TOKEN');
  }

  const user = await User.findById(payload.sub).select(
    'name email phone educationLevel institution emailVerified theme backupSettings createdAt'
  );
  if (!user) throw new ApiError(401, 'Account not found.', 'AUTH_REQUIRED');

  req.user = user;
  next();
});
