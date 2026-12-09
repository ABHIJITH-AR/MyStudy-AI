import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/http.js';

export const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);

const ensureDir = (dir) => fs.mkdirSync(dir, { recursive: true });

const pdfStorage = multer.diskStorage({
  destination(req, file, cb) {
    try {
      const dir = path.join(uploadRoot, String(req.user._id));
      ensureDir(dir);
      cb(null, dir);
    } catch (error) {
      cb(error);
    }
  },
  filename(req, file, cb) {
    cb(null, `${Date.now()}-${crypto.randomBytes(10).toString('hex')}.pdf`);
  }
});

const pdfFilter = (req, file, cb) => {
  if (file.mimetype === 'application/pdf') return cb(null, true);
  return cb(new ApiError(400, 'Only PDF files are allowed.', 'INVALID_FILE_TYPE'));
};

export const pdfUpload = multer({
  storage: pdfStorage,
  fileFilter: pdfFilter,
  // Syllabus PDFs are read fully into memory for AI analysis, so keep a safety cap.
  limits: { fileSize: 50 * 1024 * 1024 }
});

const materialStorage = multer.diskStorage({
  destination(req, file, cb) {
    try {
      const dir = path.join(uploadRoot, 'tmp');
      ensureDir(dir);
      cb(null, dir);
    } catch (error) {
      cb(error);
    }
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname || '').slice(0, 12);
    cb(null, `${Date.now()}-${crypto.randomBytes(10).toString('hex')}${ext}`);
  }
});

const materialFilter = (req, file, cb) => {
  const allowed = [
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain'
  ];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  return cb(new ApiError(400, 'Unsupported file type. Upload PDF, image, Word, PowerPoint or text files.', 'INVALID_FILE_TYPE'));
};

// PDF upload kept in memory so the route can hand it to GridFS (see services/storage.js).
// Unlike pdfUpload this does not depend on the server's local disk surviving restarts.
// Question papers are small, so a fixed 50 MB cap applies (MAX_UPLOAD_MB defaults to 0 = unlimited).
export const pdfMemoryUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: pdfFilter,
  limits: { fileSize: 50 * 1024 * 1024, files: 1 }
});

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) return cb(null, true);
    return cb(new ApiError(400, 'Only PNG, JPEG or WebP images are allowed.', 'INVALID_FILE_TYPE'));
  },
  limits: { fileSize: 8 * 1024 * 1024 }
});

export const removeFileQuietly = async (filePath) => {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore missing files
  }
};

export const chatUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) return cb(null, true);
    return cb(new ApiError(400, 'Attach a PDF or an image (PNG, JPEG, WebP or GIF).', 'INVALID_FILE_TYPE'));
  },
  limits: { fileSize: 8 * 1024 * 1024, files: 1 }
});

export const materialUpload = multer({
  storage: materialStorage,
  fileFilter: materialFilter,
  limits: { files: 1 }
});