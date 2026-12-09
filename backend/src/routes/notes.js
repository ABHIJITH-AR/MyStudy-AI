import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Note, NOTE_COLORS } from '../models/Note.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { escapeRegex } from '../utils/helpers.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const noteSchema = z.object({
  title: z.string().trim().max(200).optional().default('Untitled note'),
  content: z.string().max(50000).optional().default(''),
  color: z.enum(NOTE_COLORS).optional().default('yellow'),
  pinned: z.boolean().optional().default(false),
  subjectId: z.string().nullable().optional().default(null),
  folder: z.string().trim().max(80).optional().default(''),
  moduleName: z.string().trim().max(120).optional().default(''),
  clientId: z.string().max(100).nullable().optional().default(null)
});

const updateSchema = z.object({
  title: z.string().trim().max(200).optional(),
  content: z.string().max(50000).optional(),
  color: z.enum(NOTE_COLORS).optional(),
  pinned: z.boolean().optional(),
  subjectId: z.string().nullable().optional(),
  folder: z.string().trim().max(80).optional(),
  moduleName: z.string().trim().max(120).optional()
});

const normalizeSubjectId = (value) => {
  if (!value) return null;
  if (!mongoose.isValidObjectId(value)) throw new ApiError(400, 'Invalid subject.', 'VALIDATION_ERROR');
  return value;
};

const findNote = async (userId, id) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Note not found.', 'NOT_FOUND');
  const note = await Note.findOne({ _id: id, userId });
  if (!note) throw new ApiError(404, 'Note not found.', 'NOT_FOUND');
  return note;
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id, trashed: req.query.trashed === 'true' };
    if (req.query.subjectId && mongoose.isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    if (req.query.folder) filter.folder = req.query.folder;
    if (req.query.pinned === 'true') filter.pinned = true;
    if (req.query.q) {
      const regex = new RegExp(escapeRegex(req.query.q), 'i');
      filter.$or = [{ title: regex }, { content: regex }];
    }
    const notes = await Note.find(filter).sort({ pinned: -1, updatedAt: -1 }).limit(500);
    res.json({ notes });
  })
);

router.post(
  '/',
  validate(noteSchema),
  asyncHandler(async (req, res) => {
    const data = req.body;
    const subjectId = normalizeSubjectId(data.subjectId);

    if (data.clientId) {
      const existing = await Note.findOne({ userId: req.user._id, clientId: data.clientId });
      if (existing) return res.json({ note: existing, deduplicated: true });
    }

    const duplicate = await Note.findOne({
      userId: req.user._id,
      title: new RegExp(`^${escapeRegex(data.title)}$`, 'i'),
      content: data.content
    });
    if (duplicate && data.title !== 'Untitled note') {
      throw new ApiError(409, 'You already have a note with this title and content.', 'DUPLICATE_NOTE');
    }

    const note = await Note.create({ userId: req.user._id, ...data, subjectId });
    await logActivity(req.user._id, 'note', `Created note "${note.title}".`, { noteId: note._id });
    res.status(201).json({ note });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const note = await findNote(req.user._id, req.params.id);
    res.json({ note });
  })
);

router.patch(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const note = await findNote(req.user._id, req.params.id);
    const updates = { ...req.body };
    if ('subjectId' in updates) updates.subjectId = normalizeSubjectId(updates.subjectId);
    Object.assign(note, updates);
    note.version += 1;
    await note.save();
    res.json({ note });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const note = await findNote(req.user._id, req.params.id);
    note.trashed = true;
    note.deletedAt = new Date();
    await note.save();
    await logActivity(req.user._id, 'note', `Moved note "${note.title}" to trash.`);
    res.json({ success: true });
  })
);

router.post(
  '/:id/restore',
  asyncHandler(async (req, res) => {
    const note = await findNote(req.user._id, req.params.id);
    note.trashed = false;
    note.deletedAt = null;
    await note.save();
    res.json({ note });
  })
);

router.delete(
  '/:id/permanent',
  asyncHandler(async (req, res) => {
    const note = await findNote(req.user._id, req.params.id);
    await Note.deleteOne({ _id: note._id, userId: req.user._id });
    await logActivity(req.user._id, 'note', `Permanently deleted note "${note.title}".`);
    res.json({ success: true });
  })
);

router.post(
  '/sync',
  validate(
    z.object({
      operations: z
        .array(
          z.object({
            op: z.enum(['create', 'update', 'delete']),
            noteId: z.string().optional(),
            clientId: z.string().optional(),
            data: updateSchema.extend({ title: z.string().trim().max(200).optional(), content: z.string().max(50000).optional() }).optional()
          })
        )
        .max(200)
    })
  ),
  asyncHandler(async (req, res) => {
    const results = [];

    for (const operation of req.body.operations) {
      try {
        if (operation.op === 'create') {
          const data = operation.data || {};
          const existing = operation.clientId
            ? await Note.findOne({ userId: req.user._id, clientId: operation.clientId })
            : null;
          if (existing) {
            results.push({ status: 'created', note: existing, clientId: operation.clientId });
            continue;
          }
          const note = await Note.create({
            userId: req.user._id,
            title: data.title || 'Untitled note',
            content: data.content || '',
            color: data.color || 'yellow',
            pinned: Boolean(data.pinned),
            subjectId: normalizeSubjectId(data.subjectId || null),
            folder: data.folder || '',
            moduleName: data.moduleName || '',
            clientId: operation.clientId || null
          });
          results.push({ status: 'created', note, clientId: operation.clientId });
        } else {
          const note = await Note.findOne({
            userId: req.user._id,
            ...(operation.noteId && mongoose.isValidObjectId(operation.noteId)
              ? { _id: operation.noteId }
              : operation.clientId
                ? { clientId: operation.clientId }
                : { _id: null })
          });
          if (!note) {
            results.push({ status: 'missing', noteId: operation.noteId, clientId: operation.clientId });
            continue;
          }
          if (operation.op === 'delete') {
            await Note.deleteOne({ _id: note._id });
            results.push({ status: 'deleted', noteId: String(note._id), clientId: operation.clientId });
          } else {
            const data = operation.data || {};
            if (data.title !== undefined) note.title = data.title;
            if (data.content !== undefined) note.content = data.content;
            if (data.color !== undefined) note.color = data.color;
            if (data.pinned !== undefined) note.pinned = data.pinned;
            if ('subjectId' in data) note.subjectId = normalizeSubjectId(data.subjectId);
            note.version += 1;
            await note.save();
            results.push({ status: 'updated', note, clientId: operation.clientId });
          }
        }
      } catch (error) {
        results.push({
          status: 'error',
          message: error.message,
          noteId: operation.noteId,
          clientId: operation.clientId
        });
      }
    }

    const notes = await Note.find({ userId: req.user._id, trashed: false }).sort({ pinned: -1, updatedAt: -1 }).limit(500);
    res.json({ results, notes });
  })
);

export default router;
