import express from 'express';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { PyqPaper } from '../models/PyqPaper.js';
import { requireAuth } from '../middleware/auth.js';
import { pdfUpload, removeFileQuietly } from '../middleware/upload.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { escapeRegex } from '../utils/helpers.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const metaSchema = z.object({
  subjectName: z.string().trim().min(1, 'Subject name is required.').max(160),
  subjectId: z.string().nullable().optional().default(null),
  semester: z.string().trim().max(40).optional().default(''),
  year: z.string().trim().min(4, 'Enter the examination year.').max(10),
  examName: z.string().trim().max(160).optional().default('')
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.year) filter.year = req.query.year;
    if (req.query.subjectId && mongoose.isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    if (req.query.q) {
      const regex = new RegExp(escapeRegex(req.query.q), 'i');
      filter.$or = [{ subjectName: regex }, { examName: regex }, { year: regex }];
    }
    const papers = await PyqPaper.find(filter).sort({ year: -1, createdAt: -1 }).lean();
    res.json({ papers });
  })
);

router.post(
  '/',
  pdfUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Upload a PDF question paper.', 'VALIDATION_ERROR');

    const parsed = metaSchema.safeParse({
      subjectName: req.body?.subjectName,
      subjectId: req.body?.subjectId || null,
      semester: req.body?.semester || '',
      year: req.body?.year,
      examName: req.body?.examName || ''
    });

    if (!parsed.success) {
      await removeFileQuietly(req.file.path);
      throw new ApiError(400, 'Please check the paper details.', 'VALIDATION_ERROR', parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      })));
    }

    let subjectId = null;
    if (parsed.data.subjectId && mongoose.isValidObjectId(parsed.data.subjectId)) {
      subjectId = parsed.data.subjectId;
    }

    const paper = await PyqPaper.create({
      userId: req.user._id,
      subjectId,
      subjectName: parsed.data.subjectName,
      semester: parsed.data.semester,
      year: parsed.data.year,
      examName: parsed.data.examName,
      file: {
        fileName: req.file.originalname,
        storedName: req.file.filename,
        path: req.file.path,
        size: req.file.size,
        mime: req.file.mimetype
      }
    });

    await logActivity(req.user._id, 'pyq', `Uploaded a previous year paper for ${paper.subjectName} (${paper.year}).`);
    res.status(201).json({ paper });
  })
);

router.get(
  '/:id/download',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Paper not found.', 'NOT_FOUND');
    const paper = await PyqPaper.findOne({ _id: req.params.id, userId: req.user._id });
    if (!paper) throw new ApiError(404, 'Paper not found.', 'NOT_FOUND');
    if (!paper.file?.path || !fs.existsSync(paper.file.path)) {
      throw new ApiError(404, 'The file for this paper is missing on the server.', 'FILE_MISSING');
    }
    res.download(paper.file.path, paper.file.fileName || 'question-paper.pdf');
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Paper not found.', 'NOT_FOUND');
    const paper = await PyqPaper.findOne({ _id: req.params.id, userId: req.user._id });
    if (!paper) throw new ApiError(404, 'Paper not found.', 'NOT_FOUND');
    if (paper.file?.path) await removeFileQuietly(paper.file.path);
    await PyqPaper.deleteOne({ _id: paper._id, userId: req.user._id });
    res.json({ success: true });
  })
);

export default router;
