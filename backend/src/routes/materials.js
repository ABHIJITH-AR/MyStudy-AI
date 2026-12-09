import express from 'express';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { extractPdfText } from '../services/syllabusPdf.js';
import { StudyMaterial } from '../models/StudyMaterial.js';
import { requireAuth } from '../middleware/auth.js';
import { materialUpload, removeFileQuietly } from '../middleware/upload.js';
import { uploadFromPath, deleteFile, pipeFile, readBuffer } from '../services/storage.js';
import { logActivity } from '../services/activity.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { escapeRegex } from '../utils/helpers.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();
router.use(requireAuth);

const kindOf = (mime) => {
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'text/plain' || mime.includes('word') || mime.includes('presentation')) return 'document';
  return 'other';
};

const metaSchema = z.object({
  name: z.string().trim().min(1, 'Give the material a name.').max(200).optional(),
  description: z.string().max(1000).optional().default(''),
  subjectId: z.string().nullable().optional().default(null),
  subjectName: z.string().trim().max(160).optional().default(''),
  moduleName: z.string().trim().max(120).optional().default('')
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.kind) filter.kind = req.query.kind;
    if (req.query.subjectId && mongoose.isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    if (req.query.q) {
      const regex = new RegExp(escapeRegex(req.query.q), 'i');
      filter.$or = [{ name: regex }, { description: regex }, { subjectName: regex }, { moduleName: regex }];
    }
    const materials = await StudyMaterial.find(filter)
      .select('-extractedText')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ materials });
  })
);

router.post(
  '/',
  materialUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Choose a file to upload.', 'VALIDATION_ERROR');

    try {
      const parsed = metaSchema.safeParse({
        name: req.body?.name || req.file.originalname,
        description: req.body?.description || '',
        subjectId: req.body?.subjectId || null,
        subjectName: req.body?.subjectName || '',
        moduleName: req.body?.moduleName || ''
      });
      if (!parsed.success) {
        throw new ApiError(400, 'Please check the material details.', 'VALIDATION_ERROR', parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message
        })));
      }

      let extractedText = '';
      let extractionStatus = 'none';
      const EXTRACT_LIMIT = 50 * 1024 * 1024;
      if (req.file.mimetype === 'application/pdf' && req.file.size <= EXTRACT_LIMIT) {
        try {
          const buffer = await fs.promises.readFile(req.file.path);
          const result = await extractPdfText(buffer);
          extractedText = String(result.text || '').slice(0, 500000);
          extractionStatus = extractedText ? 'done' : 'failed';
        } catch {
          extractionStatus = 'failed';
        }
      }

      const fileId = await uploadFromPath({
        filePath: req.file.path,
        filename: req.file.originalname,
        mime: req.file.mimetype,
        metadata: { userId: String(req.user._id), module: 'material' }
      });

      const material = await StudyMaterial.create({
        userId: req.user._id,
        subjectId: parsed.data.subjectId && mongoose.isValidObjectId(parsed.data.subjectId) ? parsed.data.subjectId : null,
        subjectName: parsed.data.subjectName,
        moduleName: parsed.data.moduleName,
        name: parsed.data.name,
        description: parsed.data.description,
        kind: kindOf(req.file.mimetype),
        file: { fileId, fileName: req.file.originalname, mime: req.file.mimetype, size: req.file.size },
        extractedText,
        extractionStatus
      });

      await logActivity(req.user._id, 'material', `Uploaded study material "${material.name}".`);
      const safe = material.toObject();
      delete safe.extractedText;
      res.status(201).json({ material: safe });
    } finally {
      await removeFileQuietly(req.file.path);
    }
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    const material = await StudyMaterial.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!material) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    res.json({ material });
  })
);

router.get(
  '/:id/download',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    const material = await StudyMaterial.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!material) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    pipeFile(material.file.fileId, res, { mime: material.file.mime, filename: material.file.fileName, inline: false });
  })
);

router.get(
  '/:id/view',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    const material = await StudyMaterial.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!material) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    pipeFile(material.file.fileId, res, { mime: material.file.mime, filename: material.file.fileName, inline: true });
  })
);

router.patch(
  '/:id',
  validate(metaSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    const updates = { ...req.body };
    if (typeof updates.name !== 'string' || !updates.name.trim()) delete updates.name;
    if ('subjectId' in updates && !mongoose.isValidObjectId(updates.subjectId)) updates.subjectId = null;
    const material = await StudyMaterial.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: updates },
      { new: true, runValidators: true }
    ).select('-extractedText');
    if (!material) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    res.json({ material });
  })
);

router.post(
  '/:id/extract',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    const material = await StudyMaterial.findOne({ _id: req.params.id, userId: req.user._id });
    if (!material) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    if (material.file.mime !== 'application/pdf') throw new ApiError(400, 'Text extraction is available for PDFs only.', 'INVALID_FILE_TYPE');
    if (material.file.size > 100 * 1024 * 1024) {
      throw new ApiError(400, 'This PDF is too large for text extraction (100 MB limit).', 'FILE_TOO_LARGE');
    }
    try {
      const buffer = await readBuffer(material.file.fileId);
      const result = await extractPdfText(buffer);
      material.extractedText = String(result.text || '').slice(0, 500000);
      material.extractionStatus = material.extractedText ? 'done' : 'failed';
    } catch {
      material.extractionStatus = 'failed';
    }
    await material.save();
    res.json({ extractionStatus: material.extractionStatus, characters: material.extractedText.length });
  })
);

router.get(
  '/:id/text',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    const material = await StudyMaterial.findOne({ _id: req.params.id, userId: req.user._id }).select('extractedText extractionStatus name').lean();
    if (!material) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    res.json({ text: material.extractedText, status: material.extractionStatus });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    const material = await StudyMaterial.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!material) throw new ApiError(404, 'Material not found.', 'NOT_FOUND');
    await deleteFile(material.file.fileId);
    await StudyMaterial.deleteOne({ _id: material._id, userId: req.user._id });
    res.json({ success: true });
  })
);

export default router;
