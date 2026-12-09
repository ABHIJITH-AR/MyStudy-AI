import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { StickyNote } from '../models/StickyNote.js';
import { requireAuth } from '../middleware/auth.js';
import { imageUpload } from '../middleware/upload.js';
import { uploadBuffer, deleteFile, pipeFile } from '../services/storage.js';
import { logActivity } from '../services/activity.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();
router.use(requireAuth);

const noteSchema = z.object({
  title: z.string().trim().max(120).optional().default(''),
  content: z.string().max(5000).optional().default(''),
  color: z.enum(['yellow', 'pink', 'blue', 'green', 'purple', 'orange']).optional().default('yellow'),
  subjectId: z.string().nullable().optional().default(null),
  pinned: z.boolean().optional(),
  position: z
    .object({ x: z.number().min(0).max(5000), y: z.number().min(0).max(5000) })
    .optional()
});

const patchSchema = noteSchema.partial().extend({
  zIndex: z.number().optional()
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    filter.archived = req.query.archived === 'true';
    if (req.query.subjectId && mongoose.isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    const notes = await StickyNote.find(filter).sort({ pinned: -1, updatedAt: -1 }).lean();
    res.json({ notes });
  })
);

router.post(
  '/',
  validate(noteSchema),
  asyncHandler(async (req, res) => {
    const note = await StickyNote.create({
      userId: req.user._id,
      title: req.body.title,
      content: req.body.content,
      color: req.body.color,
      subjectId: req.body.subjectId && mongoose.isValidObjectId(req.body.subjectId) ? req.body.subjectId : null,
      pinned: Boolean(req.body.pinned),
      position: req.body.position || { x: 40, y: 40 }
    });
    await logActivity(req.user._id, 'note', 'Created a picture sticky note.');
    res.status(201).json({ note });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    res.json({ note });
  })
);

router.patch(
  '/:id',
  validate(patchSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    res.json({ note });
  })
);

router.patch(
  '/:id/pin',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOne({ _id: req.params.id, userId: req.user._id });
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    note.pinned = !note.pinned;
    await note.save();
    res.json({ note });
  })
);

router.patch(
  '/:id/position',
  validate(z.object({ x: z.number().min(0).max(5000), y: z.number().min(0).max(5000), zIndex: z.number().optional() })),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { position: { x: req.body.x, y: req.body.y }, ...(req.body.zIndex !== undefined ? { zIndex: req.body.zIndex } : {}) } },
      { new: true }
    );
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    res.json({ note });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { archived: true, archivedAt: new Date() } },
      { new: true }
    );
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    res.json({ success: true });
  })
);

router.post(
  '/:id/restore',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { archived: false, archivedAt: null } },
      { new: true }
    );
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    res.json({ note });
  })
);

router.delete(
  '/:id/permanent',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOne({ _id: req.params.id, userId: req.user._id });
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    await Promise.all((note.images || []).map((image) => deleteFile(image.fileId)));
    await StickyNote.deleteOne({ _id: note._id, userId: req.user._id });
    res.json({ success: true });
  })
);

router.post(
  '/:id/images',
  imageUpload.array('images', 5),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOne({ _id: req.params.id, userId: req.user._id });
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    if (!req.files || req.files.length === 0) throw new ApiError(400, 'Choose at least one image.', 'VALIDATION_ERROR');

    for (const file of req.files) {
      const fileId = await uploadBuffer({
        buffer: file.buffer,
        filename: file.originalname,
        mime: file.mimetype,
        metadata: { userId: String(req.user._id), noteId: String(note._id) }
      });
      note.images.push({ fileId, fileName: file.originalname, mime: file.mimetype, size: file.size });
    }
    await note.save();
    res.status(201).json({ note });
  })
);

router.get(
  '/:id/images/:imageId',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.imageId)) {
      throw new ApiError(404, 'Image not found.', 'NOT_FOUND');
    }
    const note = await StickyNote.findOne({ _id: req.params.id, userId: req.user._id });
    const image = note?.images?.find((item) => String(item.fileId) === req.params.imageId);
    if (!image) throw new ApiError(404, 'Image not found.', 'NOT_FOUND');
    pipeFile(image.fileId, res, { mime: image.mime, filename: image.fileName, inline: true });
  })
);

router.delete(
  '/:id/images/:imageId',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const note = await StickyNote.findOne({ _id: req.params.id, userId: req.user._id });
    if (!note) throw new ApiError(404, 'Sticky note not found.', 'NOT_FOUND');
    const image = note.images.find((item) => String(item.fileId) === req.params.imageId);
    if (!image) throw new ApiError(404, 'Image not found.', 'NOT_FOUND');
    await deleteFile(image.fileId);
    note.images = note.images.filter((item) => String(item.fileId) !== req.params.imageId);
    await note.save();
    res.json({ note });
  })
);

export default router;
