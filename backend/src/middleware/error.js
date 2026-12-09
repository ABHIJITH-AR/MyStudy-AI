import multer from 'multer';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { ApiError } from '../utils/http.js';
import { env } from '../config/env.js';

export const notFound = (req, res, next) => {
  next(new ApiError(404, 'Route not found.', 'NOT_FOUND'));
};

export const errorHandler = (err, req, res, _next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ message: err.message, code: err.code, details: err.details });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      message: 'Please check the highlighted fields.',
      code: 'VALIDATION_ERROR',
      details: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
    });
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? env.MAX_UPLOAD_MB > 0
          ? `File is too large. Maximum size is ${env.MAX_UPLOAD_MB}MB.`
          : 'File is too large.'
        : 'File upload failed.';
    return res.status(400).json({ message, code: 'UPLOAD_ERROR' });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({
      message: 'Please check the submitted data.',
      code: 'VALIDATION_ERROR',
      details: Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }))
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({ message: 'That record already exists.', code: 'DUPLICATE' });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return res.status(401).json({ message: 'Your session has expired. Please sign in again.', code: 'INVALID_TOKEN' });
  }

  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    return res.status(400).json({ message: 'Invalid JSON body.', code: 'BAD_REQUEST' });
  }

  // eslint-disable-next-line no-console
  console.error('[server error]', err);
  return res.status(500).json({ message: 'Something went wrong. Please try again.', code: 'SERVER_ERROR' });
};
