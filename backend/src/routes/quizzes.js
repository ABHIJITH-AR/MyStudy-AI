import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Quiz } from '../models/Quiz.js';
import { requireAuth } from '../middleware/auth.js';
import { generateJson } from '../services/gemini.js';
import { logActivity } from '../services/activity.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();
router.use(requireAuth);

const questionInput = z.object({
  question: z.string().trim().min(3).max(2000),
  type: z.enum(['mcq', 'truefalse', 'short']).default('mcq'),
  options: z.array(z.string().trim().max(400)).max(6).optional().default([]),
  correctAnswer: z.string().trim().max(1000),
  explanation: z.string().max(3000).optional().default(''),
  topic: z.string().max(120).optional().default(''),
  marks: z.number().int().min(1).max(20).optional().default(1)
});

const generatedQuizSchema = z.object({
  title: z.string().trim().min(3).max(200),
  questions: z.array(questionInput).min(1).max(20)
});

const generateSchema = z.object({
  subjectName: z.string().trim().min(2, 'Add a subject name.').max(160),
  moduleName: z.string().trim().max(120).optional().default(''),
  topic: z.string().trim().max(200).optional().default(''),
  numQuestions: z.coerce.number().int().min(3).max(15).default(8),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
  language: z.enum(['en', 'ml']).default('en'),
  timeLimitMinutes: z.coerce.number().int().min(0).max(180).default(0),
  subjectId: z.string().nullable().optional().default(null)
});

const attemptSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.string().max(4000).optional().default('')
      })
    )
    .max(50)
});

const geminiTestSchema = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          type: { type: 'STRING', enum: ['mcq', 'truefalse', 'short'] },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          correctAnswer: { type: 'STRING' },
          explanation: { type: 'STRING' },
          topic: { type: 'STRING' },
          marks: { type: 'INTEGER' }
        },
        required: ['question', 'type', 'correctAnswer', 'explanation', 'marks']
      }
    }
  },
  required: ['title', 'questions']
};

const normalize = (value = '') =>
  String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const gradeAnswer = (question, answer) => {
  const given = normalize(answer);
  if (!given) return false;
  const expected = normalize(question.correctAnswer);
  if (!expected) return false;
  if (given === expected) return true;
  if (question.type === 'short') {
    const expectedParts = expected.split(/[;,]|\bor\b/).map((part) => part.trim()).filter(Boolean);
    if (expectedParts.some((part) => part && (given.includes(part) || part.includes(given)))) return true;
    const expectedWords = new Set(expected.split(' ').filter((word) => word.length > 2));
    const givenWords = new Set(given.split(' '));
    const overlap = [...expectedWords].filter((word) => givenWords.has(word)).length;
    return expectedWords.size > 0 && overlap / expectedWords.size >= 0.6;
  }
  return false;
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { userId: req.user._id };
    if (req.query.subjectId && mongoose.isValidObjectId(req.query.subjectId)) filter.subjectId = req.query.subjectId;
    const quizzes = await Quiz.find(filter)
      .select('title subjectName moduleName difficulty language source timeLimitMinutes questions createdAt updatedAt attempts')
      .sort({ createdAt: -1 })
      .lean();
    const summaries = quizzes.map((quiz) => {
      const attempts = quiz.attempts || [];
      const best = attempts.reduce((max, attempt) => {
        const pct = attempt.maxScore ? (attempt.score / attempt.maxScore) * 100 : 0;
        return Math.max(max, pct);
      }, 0);
      return {
        id: quiz._id,
        title: quiz.title,
        subjectName: quiz.subjectName,
        moduleName: quiz.moduleName,
        difficulty: quiz.difficulty,
        language: quiz.language,
        source: quiz.source,
        timeLimitMinutes: quiz.timeLimitMinutes,
        questionCount: quiz.questions.length,
        attemptCount: attempts.length,
        bestScore: Math.round(best),
        createdAt: quiz.createdAt
      };
    });
    res.json({ quizzes: summaries });
  })
);

router.post(
  '/generate',
  validate(generateSchema),
  asyncHandler(async (req, res) => {
    const { subjectName, moduleName, topic, numQuestions, difficulty, language, timeLimitMinutes, subjectId } = req.body;
    const languageLine =
      language === 'ml'
        ? 'Write every question, option, answer and explanation in Malayalam (Unicode). Keep technical terms readable.'
        : 'Write every question, option, answer and explanation in simple English.';
    const prompt = `Create a ${numQuestions}-question quiz for a university student.
Subject: ${subjectName}
${moduleName ? `Module: ${moduleName}` : ''}
${topic ? `Focus topic: ${topic}` : ''}
Difficulty: ${difficulty}
${languageLine}
Mix question types: mostly multiple choice (4 options), a few true/false, and 1-2 short answer questions.
For true/false questions set type "truefalse", options ["True","False"], and correctAnswer exactly "True" or "False".
For short questions options must be []. Every question needs a clear explanation and marks between 1 and 5 (total around ${numQuestions * 2}).`;

    const generated = await generateJson({
      system:
        'You are an experienced university examiner who writes accurate, syllabus-focused quizzes. Never invent facts. Reply with JSON only.',
      prompt,
      schema: geminiTestSchema,
      validator: generatedQuizSchema,
      temperature: 0.5
    });

    const quiz = await Quiz.create({
      userId: req.user._id,
      subjectId: subjectId && mongoose.isValidObjectId(subjectId) ? subjectId : null,
      subjectName,
      moduleName,
      title: generated.title || `${subjectName} quiz`,
      difficulty,
      language,
      source: 'ai',
      timeLimitMinutes,
      questions: generated.questions.map((question) => ({
        ...question,
        options: question.type === 'mcq' ? question.options.slice(0, 6) : question.type === 'truefalse' ? ['True', 'False'] : []
      }))
    });

    await logActivity(req.user._id, 'quiz', `Generated a ${quiz.questions.length}-question quiz for ${subjectName}.`);
    res.status(201).json({ quiz });
  })
);

router.post(
  '/',
  validate(
    z.object({
      title: z.string().trim().min(3).max(200),
      subjectName: z.string().trim().max(160).optional().default(''),
      moduleName: z.string().trim().max(120).optional().default(''),
      subjectId: z.string().nullable().optional().default(null),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      language: z.enum(['en', 'ml']).default('en'),
      timeLimitMinutes: z.coerce.number().int().min(0).max(180).default(0),
      questions: z.array(questionInput).min(1).max(50)
    })
  ),
  asyncHandler(async (req, res) => {
    const quiz = await Quiz.create({
      userId: req.user._id,
      subjectId: req.body.subjectId && mongoose.isValidObjectId(req.body.subjectId) ? req.body.subjectId : null,
      subjectName: req.body.subjectName,
      moduleName: req.body.moduleName,
      title: req.body.title,
      difficulty: req.body.difficulty,
      language: req.body.language,
      source: 'manual',
      timeLimitMinutes: req.body.timeLimitMinutes,
      questions: req.body.questions
    });
    res.status(201).json({ quiz });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Quiz not found.', 'NOT_FOUND');
    const quiz = await Quiz.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!quiz) throw new ApiError(404, 'Quiz not found.', 'NOT_FOUND');
    res.json({ quiz });
  })
);

router.post(
  '/:id/attempt',
  validate(attemptSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Quiz not found.', 'NOT_FOUND');
    const quiz = await Quiz.findOne({ _id: req.params.id, userId: req.user._id });
    if (!quiz) throw new ApiError(404, 'Quiz not found.', 'NOT_FOUND');

    const answerMap = new Map(req.body.answers.map((answer) => [String(answer.questionId), answer.answer]));
    const graded = quiz.questions.map((question) => {
      const answer = answerMap.get(String(question._id)) || '';
      const correct = gradeAnswer(question, answer);
      return { questionId: question._id, answer, correct, awarded: correct ? question.marks : 0 };
    });
    const score = graded.reduce((sum, item) => sum + item.awarded, 0);
    const maxScore = quiz.questions.reduce((sum, question) => sum + question.marks, 0);

    const attempt = { answers: graded, score, maxScore, startedAt: new Date(), completedAt: new Date() };
    quiz.attempts.push(attempt);
    if (quiz.attempts.length > 50) quiz.attempts = quiz.attempts.slice(-50);
    await quiz.save();

    const attemptDoc = quiz.attempts[quiz.attempts.length - 1];
    const review = quiz.questions.map((question) => {
      const entry = graded.find((item) => String(item.questionId) === String(question._id));
      return {
        questionId: question._id,
        question: question.question,
        type: question.type,
        options: question.options,
        correctAnswer: question.correctAnswer,
        explanation: question.explanation,
        marks: question.marks,
        answer: entry?.answer || '',
        correct: Boolean(entry?.correct)
      };
    });

    await logActivity(req.user._id, 'quiz', `Completed quiz "${quiz.title}" scoring ${score}/${maxScore}.`);
    res.json({ attemptId: attemptDoc._id, score, maxScore, percentage: Math.round((score / Math.max(maxScore, 1)) * 100), review });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Quiz not found.', 'NOT_FOUND');
    const result = await Quiz.deleteOne({ _id: req.params.id, userId: req.user._id });
    if (!result.deletedCount) throw new ApiError(404, 'Quiz not found.', 'NOT_FOUND');
    res.json({ success: true });
  })
);

export default router;
