import express from 'express';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { SyllabusSubject } from '../models/SyllabusSubject.js';
import { KTU_META } from '../config/ktu.js';
import { aiConfigured } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { pdfUpload, removeFileQuietly } from '../middleware/upload.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { extractPdfText } from '../services/syllabusPdf.js';
import { generateJson } from '../services/gemini.js';
import { syllabusGeminiSchema, syllabusResultSchema } from '../services/aiSchemas.js';
import { syllabusPrompt } from '../services/aiPrompts.js';
import { logActivity } from '../services/activity.js';
import { escapeRegex } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth);

const moduleSchema = z.object({
  number: z.string().max(20).optional().default(''),
  title: z.string().trim().min(1, 'Module title is required.').max(300),
  topics: z
    .array(z.object({ title: z.string().trim().min(1).max(300), completed: z.boolean().optional().default(false) }))
    .optional()
    .default([])
});

const createSchema = z.object({
  scheme: z.string().trim().max(40).optional().default('2024'),
  branch: z.string().trim().max(60).optional().default('CSE'),
  semester: z.string().trim().max(40).optional().default(''),
  code: z.string().trim().max(40).optional().default(''),
  name: z.string().trim().min(1, 'Subject name is required.').max(200),
  modules: z.array(moduleSchema).optional().default([]),
  outcomes: z.array(z.string().trim().max(1000)).optional().default([])
});

const updateSchema = createSchema.partial();

const withProgress = (subject) => {
  let totalTopics = 0;
  let completedTopics = 0;
  (subject.modules || []).forEach((module) => {
    (module.topics || []).forEach((topic) => {
      totalTopics += 1;
      if (topic.completed) completedTopics += 1;
    });
  });
  return {
    ...subject,
    totalTopics,
    completedTopics,
    progress: totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0
  };
};

router.get('/meta', (req, res) => {
  res.json({ ...KTU_META, aiConfigured });
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.semester) filter.semester = req.query.semester;
    if (req.query.branch) filter.branch = req.query.branch;
    if (req.query.q) {
      const regex = new RegExp(escapeRegex(req.query.q), 'i');
      filter.$or = [{ name: regex }, { code: regex }];
    }
    const subjects = await SyllabusSubject.find(filter).sort({ semester: 1, name: 1 }).lean();
    res.json({ subjects: subjects.map((subject) => withProgress(subject)) });
  })
);

router.post(
  '/',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const subject = await SyllabusSubject.create({
      userId: req.user._id,
      ...req.body,
      modules: (req.body.modules || []).map((module) => ({
        number: module.number,
        title: module.title,
        topics: (module.topics || []).map((topic) => ({ title: topic.title, completed: Boolean(topic.completed) }))
      })),
      source: 'manual'
    });
    await logActivity(req.user._id, 'syllabus', `Added syllabus for "${subject.name}".`, { syllabusId: subject._id });
    res.status(201).json({ subject: withProgress(subject.toObject()) });
  })
);

router.post(
  '/import',
  pdfUpload.single('document'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Upload a syllabus PDF.', 'VALIDATION_ERROR');

    const fields = {
      scheme: String(req.body?.scheme || '2024').slice(0, 40),
      branch: String(req.body?.branch || 'CSE').slice(0, 60),
      semester: String(req.body?.semester || '').slice(0, 40),
      code: String(req.body?.code || '').slice(0, 40),
      subjectName: String(req.body?.subjectName || '').trim().slice(0, 200),
      language: req.body?.language === 'ml' ? 'ml' : 'en'
    };

    let extracted;
    try {
      const buffer = await fs.promises.readFile(req.file.path);
      extracted = await extractPdfText(buffer);
    } catch (error) {
      await removeFileQuietly(req.file.path);
      throw new ApiError(
        422,
        'Could not read text from this PDF. It may be scanned images. Try a text-based PDF or add the syllabus manually.',
        'PDF_EXTRACTION_FAILED',
        { reason: error.message }
      );
    }

    if (!extracted.text || extracted.text.length < 20) {
      await removeFileQuietly(req.file.path);
      throw new ApiError(
        422,
        'No selectable text was found in this PDF. Scanned documents are not supported yet — add the syllabus manually.',
        'PDF_EMPTY'
      );
    }

    const document = {
      fileName: req.file.originalname,
      path: req.file.path,
      size: req.file.size,
      uploadedAt: new Date()
    };

    let organized = null;
    let aiError = null;

    if (aiConfigured) {
      try {
        organized = await generateJson({
          system:
            'You extract and organize syllabus documents faithfully. Never invent module content or outcomes. Return only JSON matching the requested schema.',
          prompt: syllabusPrompt({
            text: extracted.text,
            scheme: fields.scheme,
            branch: fields.branch,
            semester: fields.semester,
            subjectName: fields.subjectName
          }),
          schema: syllabusGeminiSchema,
          validator: syllabusResultSchema,
          temperature: 0.1
        });
      } catch (error) {
        aiError = error.message;
      }
    }

    const fallbackName =
      fields.subjectName ||
      req.file.originalname.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() ||
      'Uploaded syllabus';

    const subject = await SyllabusSubject.create({
      userId: req.user._id,
      scheme: fields.scheme,
      branch: fields.branch,
      semester: fields.semester,
      code: fields.code || organized?.subjectCode || '',
      name: fields.subjectName || organized?.subjectName || fallbackName,
      modules:
        organized?.modules?.map((module) => ({
          number: module.number,
          title: module.title,
          topics: (module.topics || []).map((title) => ({ title, completed: false }))
        })) || [],
      outcomes: organized?.outcomes || [],
      source: organized ? 'ai-extracted' : 'upload',
      document
    });

    await logActivity(req.user._id, 'syllabus', `Imported syllabus "${subject.name}".`, { syllabusId: subject._id });

    res.status(201).json({
      subject: withProgress(subject.toObject()),
      requiresReview: !organized,
      aiStructured: Boolean(organized),
      aiError,
      pages: extracted.pages,
      extractedTextPreview: extracted.text.slice(0, 5000),
      message: organized
        ? 'Syllabus extracted and organized. Please review the modules carefully.'
        : aiConfigured
          ? 'The PDF was uploaded but the AI could not organize it. You can review the extracted text and add modules manually.'
          : 'The PDF was uploaded. AI structuring is not configured, so please add modules manually.'
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');
    const subject = await SyllabusSubject.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!subject) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');
    res.json({ subject: withProgress(subject) });
  })
);

router.patch(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');
    const subject = await SyllabusSubject.findOne({ _id: req.params.id, userId: req.user._id });
    if (!subject) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');

    if (req.body.name !== undefined) subject.name = req.body.name;
    if (req.body.code !== undefined) subject.code = req.body.code;
    if (req.body.semester !== undefined) subject.semester = req.body.semester;
    if (req.body.branch !== undefined) subject.branch = req.body.branch;
    if (req.body.scheme !== undefined) subject.scheme = req.body.scheme;
    if (req.body.outcomes !== undefined) subject.outcomes = req.body.outcomes;
    if (req.body.modules !== undefined) {
      subject.modules = req.body.modules.map((module) => ({
        number: module.number,
        title: module.title,
        topics: (module.topics || []).map((topic) => ({
          title: topic.title,
          completed: Boolean(topic.completed)
        }))
      }));
    }
    await subject.save();
    res.json({ subject: withProgress(subject.toObject()) });
  })
);

router.patch(
  '/:id/modules/:moduleId/topics/:topicId',
  validate(z.object({ completed: z.boolean() })),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');
    const subject = await SyllabusSubject.findOne({ _id: req.params.id, userId: req.user._id });
    if (!subject) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');

    const module = mongoose.isValidObjectId(req.params.moduleId)
      ? subject.modules.id(req.params.moduleId)
      : null;
    if (!module) throw new ApiError(404, 'Module not found.', 'NOT_FOUND');

    const topic = mongoose.isValidObjectId(req.params.topicId) ? module.topics.id(req.params.topicId) : null;
    if (!topic) throw new ApiError(404, 'Topic not found.', 'NOT_FOUND');

    topic.completed = req.body.completed;
    topic.completedAt = req.body.completed ? new Date() : null;
    await subject.save();
    res.json({ subject: withProgress(subject.toObject()) });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');
    const subject = await SyllabusSubject.findOne({ _id: req.params.id, userId: req.user._id });
    if (!subject) throw new ApiError(404, 'Syllabus not found.', 'NOT_FOUND');
    if (subject.document?.path) await removeFileQuietly(subject.document.path);
    await SyllabusSubject.deleteOne({ _id: subject._id, userId: req.user._id });
    await logActivity(req.user._id, 'syllabus', `Deleted syllabus "${subject.name}".`);
    res.json({ success: true });
  })
);

export default router;
