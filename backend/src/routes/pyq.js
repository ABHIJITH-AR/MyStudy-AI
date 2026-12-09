import express from 'express';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { PyqPaper } from '../models/PyqPaper.js';
import { requireAuth } from '../middleware/auth.js';
import { pdfMemoryUpload, removeFileQuietly } from '../middleware/upload.js';
import { uploadBuffer, deleteFile, pipeFile } from '../services/storage.js';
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
    // Never send server filesystem paths (legacy papers) to the browser.
    const papers = await PyqPaper.find(filter)
      .select('-file.path -file.storedName')
      .sort({ year: -1, createdAt: -1 })
      .lean();
    res.json({ papers });
  })
);

router.post(
  '/',
  pdfMemoryUpload.single('file'),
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
      throw new ApiError(400, 'Please check the paper details.', 'VALIDATION_ERROR', parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      })));
    }

    let subjectId = null;
    if (parsed.data.subjectId && mongoose.isValidObjectId(parsed.data.subjectId)) {
      subjectId = parsed.data.subjectId;
    }

    const fileId = await uploadBuffer({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      mime: req.file.mimetype,
      metadata: { userId: String(req.user._id), module: 'pyq' }
    });

    let paper;
    try {
      paper = await PyqPaper.create({
        userId: req.user._id,
        subjectId,
        subjectName: parsed.data.subjectName,
        semester: parsed.data.semester,
        year: parsed.data.year,
        examName: parsed.data.examName,
        file: {
          fileId,
          fileName: req.file.originalname,
          size: req.file.size,
          mime: req.file.mimetype
        }
      });
    } catch (error) {
      // Do not leave an orphaned file behind if the record could not be saved.
      await deleteFile(fileId);
      throw error;
    }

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
    const fileName = paper.file?.fileName || 'question-paper.pdf';

    if (paper.file?.fileId) {
      pipeFile(paper.file.fileId, res, { mime: paper.file.mime || 'application/pdf', filename: fileName, inline: false });
      return;
    }

    // Papers uploaded before the move to GridFS were saved on the server's disk.
    if (!paper.file?.path || !fs.existsSync(paper.file.path)) {
      throw new ApiError(404, 'The file for this paper is missing on the server.', 'FILE_MISSING');
    }
    res.download(paper.file.path, fileName);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Paper not found.', 'NOT_FOUND');
    const paper = await PyqPaper.findOne({ _id: req.params.id, userId: req.user._id });
    if (!paper) throw new ApiError(404, 'Paper not found.', 'NOT_FOUND');
    if (paper.file?.fileId) await deleteFile(paper.file.fileId);
    if (paper.file?.path) await removeFileQuietly(paper.file.path);
    await PyqPaper.deleteOne({ _id: paper._id, userId: req.user._id });
    res.json({ success: true });
  })
);

export default router;
