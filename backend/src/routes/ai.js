import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Evaluation } from '../models/Evaluation.js';
import { QuestionPaper } from '../models/QuestionPaper.js';
import { Assignment } from '../models/Assignment.js';
import { Diagram } from '../models/Diagram.js';
import { VivaSession } from '../models/VivaSession.js';
import { Subject } from '../models/Subject.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimits.js';
import { imageUpload } from '../middleware/upload.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { generateJson, aiStatus } from '../services/gemini.js';
import {
  evaluationGeminiSchema,
  evaluationResultSchema,
  questionPaperGeminiSchema,
  questionPaperResultSchema,
  assignmentGeminiSchema,
  assignmentResultSchema,
  mathGeminiSchema,
  mathResultSchema,
  diagramGeminiSchema,
  diagramResultSchema,
  vivaQuestionsGeminiSchema,
  vivaQuestionsResultSchema,
  vivaEvaluationGeminiSchema,
  vivaEvaluationResultSchema
} from '../services/aiSchemas.js';
import {
  evaluationPrompt,
  questionPaperPrompt,
  assignmentPrompt,
  mathPrompt,
  diagramPrompt,
  vivaQuestionsPrompt,
  vivaEvaluationPrompt
} from '../services/aiPrompts.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const ownedSubjectId = async (userId, value) => {
  if (!value) return null;
  if (!mongoose.isValidObjectId(value)) return null;
  const subject = await Subject.findOne({ _id: value, userId }).select('_id');
  return subject ? subject._id : null;
};

const cleanMermaid = (code) =>
  String(code || '')
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

router.get('/status', (req, res) => {
  res.json(aiStatus());
});

// Answer evaluator
const evaluateInput = z.object({
  question: z.string().trim().min(3, 'Enter the question.').max(5000),
  referenceAnswer: z.string().trim().max(20000).optional().default(''),
  studentAnswer: z.string().trim().min(3, 'Enter the student answer.').max(20000),
  maxMarks: z.coerce.number().min(1, 'Maximum marks must be at least 1.').max(200),
  subjectId: z.string().nullable().optional().default(null),
  language: z.enum(['en', 'ml']).optional().default('en')
});

router.post(
  '/evaluate',
  aiLimiter,
  validate(evaluateInput),
  asyncHandler(async (req, res) => {
    const { question, referenceAnswer, studentAnswer, maxMarks, language } = req.body;
    const subjectId = await ownedSubjectId(req.user._id, req.body.subjectId);

    const result = await generateJson({
      system:
        'You are a fair, experienced university examiner. Evaluate answers objectively against academic standards. Return only JSON matching the requested schema.',
      prompt: evaluationPrompt({ question, referenceAnswer, studentAnswer, maxMarks, language }),
      schema: evaluationGeminiSchema,
      validator: evaluationResultSchema
    });

    result.marksObtained = Math.max(0, Math.min(maxMarks, Math.round(result.marksObtained * 2) / 2));

    const evaluation = await Evaluation.create({
      userId: req.user._id,
      subjectId,
      question,
      referenceAnswer,
      studentAnswer,
      maxMarks,
      result
    });

    await logActivity(req.user._id, 'evaluation', `AI evaluated an answer (${result.marksObtained}/${maxMarks}).`, {
      evaluationId: evaluation._id
    });

    res.status(201).json({ evaluation });
  })
);

router.get(
  '/evaluations',
  asyncHandler(async (req, res) => {
    const evaluations = await Evaluation.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ evaluations });
  })
);

router.get(
  '/evaluations/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Evaluation not found.', 'NOT_FOUND');
    const evaluation = await Evaluation.findOne({ _id: req.params.id, userId: req.user._id });
    if (!evaluation) throw new ApiError(404, 'Evaluation not found.', 'NOT_FOUND');
    res.json({ evaluation });
  })
);

router.delete(
  '/evaluations/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Evaluation not found.', 'NOT_FOUND');
    await Evaluation.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.json({ success: true });
  })
);

// Question paper generator
const questionPaperInput = z.object({
  subjectName: z.string().trim().min(1, 'Subject name is required.').max(160),
  subjectId: z.string().nullable().optional().default(null),
  semester: z.string().trim().max(40).optional().default(''),
  module: z.string().trim().max(160).optional().default('All modules'),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).optional().default('medium'),
  totalMarks: z.coerce.number().int().min(5, 'Total marks must be at least 5.').max(500),
  questionCount: z.coerce.number().int().min(1).max(50),
  questionTypes: z
    .array(z.enum(['MCQ', 'Short Answer', 'Descriptive', 'Numerical']))
    .min(1, 'Select at least one question type.'),
  language: z.enum(['en', 'ml']).optional().default('en')
});

router.post(
  '/question-paper',
  aiLimiter,
  validate(questionPaperInput),
  asyncHandler(async (req, res) => {
    const input = req.body;
    const subjectId = await ownedSubjectId(req.user._id, input.subjectId);

    const generated = await generateJson({
      system:
        'You are an experienced university examination paper setter. Create accurate, well-balanced question papers with answer keys. Return only JSON matching the requested schema.',
      prompt: questionPaperPrompt(input),
      schema: questionPaperGeminiSchema,
      validator: questionPaperResultSchema,
      temperature: 0.5
    });

    const distributionMap = new Map();
    generated.questions.forEach((question) => {
      const key = question.type || 'Question';
      const entry = distributionMap.get(key) || { type: key, count: 0, marks: 0 };
      entry.count += 1;
      entry.marks += Number(question.marks) || 0;
      distributionMap.set(key, entry);
    });

    const paper = await QuestionPaper.create({
      userId: req.user._id,
      subjectId,
      subjectName: input.subjectName,
      title: generated.title || `${input.subjectName} - Practice Question Paper`,
      semester: input.semester,
      module: input.module,
      difficulty: input.difficulty,
      totalMarks: input.totalMarks,
      questionTypes: input.questionTypes,
      instructions: generated.instructions,
      markDistribution: Array.from(distributionMap.values()),
      questions: generated.questions
    });

    await logActivity(req.user._id, 'paper', `Generated a question paper for ${paper.subjectName}.`, { paperId: paper._id });

    res.status(201).json({ paper });
  })
);

router.get(
  '/question-papers',
  asyncHandler(async (req, res) => {
    const papers = await QuestionPaper.find({ userId: req.user._id })
      .select('subjectName title semester module difficulty totalMarks questionTypes createdAt questions')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({
      papers: papers.map((paper) => ({
        ...paper,
        questionCount: (paper.questions || []).length,
        questions: undefined
      }))
    });
  })
);

router.get(
  '/question-papers/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Question paper not found.', 'NOT_FOUND');
    const paper = await QuestionPaper.findOne({ _id: req.params.id, userId: req.user._id });
    if (!paper) throw new ApiError(404, 'Question paper not found.', 'NOT_FOUND');
    res.json({ paper });
  })
);

router.delete(
  '/question-papers/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Question paper not found.', 'NOT_FOUND');
    await QuestionPaper.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.json({ success: true });
  })
);

// Assignment generator
const assignmentInput = z.object({
  subjectName: z.string().trim().min(1, 'Subject name is required.').max(160),
  subjectId: z.string().nullable().optional().default(null),
  topic: z.string().trim().min(2, 'Enter the assignment topic.').max(300),
  type: z.string().trim().max(100).optional().default('Essay'),
  wordLimit: z.coerce.number().int().min(100, 'Word limit must be at least 100.').max(10000),
  academicLevel: z.string().trim().max(100).optional().default('Undergraduate'),
  language: z.enum(['en', 'ml']).optional().default('en')
});

router.post(
  '/assignment',
  aiLimiter,
  validate(assignmentInput),
  asyncHandler(async (req, res) => {
    const input = req.body;
    const subjectId = await ownedSubjectId(req.user._id, input.subjectId);

    const generated = await generateJson({
      system:
        'You are an academic writing assistant for university students. Produce original, well-structured educational content and never invent verifiable citations. Return only JSON matching the requested schema.',
      prompt: assignmentPrompt(input),
      schema: assignmentGeminiSchema,
      validator: assignmentResultSchema,
      temperature: 0.6
    });

    generated.references = generated.references.map((reference) => ({
      citation: reference.citation,
      note: reference.note || 'AI-suggested reference. Verify before submitting.',
      aiGenerated: true
    }));

    const assignment = await Assignment.create({
      userId: req.user._id,
      subjectId,
      subjectName: input.subjectName,
      topic: input.topic,
      type: input.type,
      wordLimit: input.wordLimit,
      academicLevel: input.academicLevel,
      content: generated
    });

    await logActivity(req.user._id, 'assignment', `Generated an assignment on "${input.topic}".`, {
      assignmentId: assignment._id
    });

    res.status(201).json({ assignment });
  })
);

const assignmentContentSchema = z.object({
  title: z.string().max(300).default(''),
  outline: z.array(z.string().max(1000)).default([]),
  introduction: z.string().max(50000).default(''),
  sections: z.array(z.object({ heading: z.string().max(300), body: z.string().max(50000) })).default([]),
  conclusion: z.string().max(50000).default(''),
  references: z
    .array(
      z.object({
        citation: z.string().max(1000),
        note: z.string().max(1000).default(''),
        aiGenerated: z.boolean().default(true)
      })
    )
    .default([])
});

router.get(
  '/assignments',
  asyncHandler(async (req, res) => {
    const assignments = await Assignment.find({ userId: req.user._id })
      .select('subjectName topic type wordLimit academicLevel createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();
    res.json({ assignments });
  })
);

router.get(
  '/assignments/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Assignment not found.', 'NOT_FOUND');
    const assignment = await Assignment.findOne({ _id: req.params.id, userId: req.user._id });
    if (!assignment) throw new ApiError(404, 'Assignment not found.', 'NOT_FOUND');
    res.json({ assignment });
  })
);

router.patch(
  '/assignments/:id',
  validate(z.object({ content: assignmentContentSchema })),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Assignment not found.', 'NOT_FOUND');
    const assignment = await Assignment.findOne({ _id: req.params.id, userId: req.user._id });
    if (!assignment) throw new ApiError(404, 'Assignment not found.', 'NOT_FOUND');
    assignment.content = req.body.content;
    await assignment.save();
    await logActivity(req.user._id, 'assignment', `Edited assignment "${assignment.topic}".`);
    res.json({ assignment });
  })
);

router.delete(
  '/assignments/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Assignment not found.', 'NOT_FOUND');
    await Assignment.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.json({ success: true });
  })
);

// Math solver
router.post(
  '/math',
  aiLimiter,
  imageUpload.single('image'),
  asyncHandler(async (req, res) => {
    const problem = String(req.body?.problem || '').trim();
    const language = req.body?.language === 'ml' ? 'ml' : 'en';

    if (!problem && !req.file) throw new ApiError(400, 'Enter a problem or upload an image of it.', 'VALIDATION_ERROR');
    if (problem && problem.length > 5000) throw new ApiError(400, 'The problem is too long.', 'VALIDATION_ERROR');

    const images = req.file
      ? [{ mimeType: req.file.mimetype, data: req.file.buffer.toString('base64') }]
      : [];

    const promptText = problem || 'Solve the mathematical problem shown in the attached image.';

    const result = await generateJson({
      system:
        'You are an expert mathematics tutor. Solve problems accurately and explain each step. Return only JSON matching the requested schema.',
      prompt: mathPrompt({ problem: promptText, language }),
      schema: mathGeminiSchema,
      validator: mathResultSchema,
      images,
      temperature: 0.2
    });

    await logActivity(req.user._id, 'math', 'Solved a math problem with AI.');
    res.json({ result });
  })
);

// Diagram generator
const diagramInput = z.object({
  topic: z.string().trim().min(2, 'Enter a topic.').max(300),
  type: z.string().trim().max(80).optional().default('flowchart'),
  instructions: z.string().trim().max(2000).optional().default(''),
  language: z.enum(['en', 'ml']).optional().default('en')
});

router.post(
  '/diagram',
  aiLimiter,
  validate(diagramInput),
  asyncHandler(async (req, res) => {
    const input = req.body;
    const generated = await generateJson({
      system:
        'You create accurate educational diagrams as valid Mermaid.js code. Return only JSON matching the requested schema.',
      prompt: diagramPrompt(input),
      schema: diagramGeminiSchema,
      validator: diagramResultSchema,
      temperature: 0.4
    });

    const diagram = await Diagram.create({
      userId: req.user._id,
      topic: input.topic,
      type: input.type,
      instructions: input.instructions,
      title: generated.title || input.topic,
      mermaid: cleanMermaid(generated.mermaid),
      explanation: generated.explanation
    });

    await logActivity(req.user._id, 'diagram', `Generated a diagram for "${input.topic}".`, { diagramId: diagram._id });
    res.status(201).json({ diagram });
  })
);

router.get(
  '/diagrams',
  asyncHandler(async (req, res) => {
    const diagrams = await Diagram.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ diagrams });
  })
);

router.patch(
  '/diagrams/:id',
  validate(
    z.object({
      title: z.string().trim().max(300).optional(),
      mermaid: z.string().min(3).max(50000).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Diagram not found.', 'NOT_FOUND');
    const diagram = await Diagram.findOne({ _id: req.params.id, userId: req.user._id });
    if (!diagram) throw new ApiError(404, 'Diagram not found.', 'NOT_FOUND');
    if (req.body.title !== undefined) diagram.title = req.body.title;
    if (req.body.mermaid !== undefined) diagram.mermaid = cleanMermaid(req.body.mermaid);
    await diagram.save();
    res.json({ diagram });
  })
);

router.delete(
  '/diagrams/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Diagram not found.', 'NOT_FOUND');
    await Diagram.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.json({ success: true });
  })
);

// Lab viva simulator
const vivaInput = z.object({
  subjectName: z.string().trim().min(1, 'Subject name is required.').max(160),
  subjectId: z.string().nullable().optional().default(null),
  experiment: z.string().trim().min(2, 'Enter the experiment name.').max(300),
  questionCount: z.coerce.number().int().min(1).max(20).optional().default(5),
  language: z.enum(['en', 'ml']).optional().default('en')
});

router.post(
  '/viva',
  aiLimiter,
  validate(vivaInput),
  asyncHandler(async (req, res) => {
    const input = req.body;
    const subjectId = await ownedSubjectId(req.user._id, input.subjectId);

    const generated = await generateJson({
      system:
        'You are a university laboratory examiner. Generate precise viva questions with model answers. Return only JSON matching the requested schema.',
      prompt: vivaQuestionsPrompt(input),
      schema: vivaQuestionsGeminiSchema,
      validator: vivaQuestionsResultSchema,
      temperature: 0.5
    });

    const session = await VivaSession.create({
      userId: req.user._id,
      subjectId,
      subjectName: input.subjectName,
      experiment: input.experiment,
      language: input.language,
      status: 'in_progress',
      questions: generated.questions.slice(0, input.questionCount).map((question) => ({
        question: question.question,
        expectedAnswer: question.expectedAnswer,
        studentAnswer: '',
        evaluation: { maxScore: 10 }
      })),
      maxScore: 10 * generated.questions.slice(0, input.questionCount).length
    });

    await logActivity(req.user._id, 'viva', `Started a viva simulator for "${input.experiment}".`, { vivaId: session._id });
    res.status(201).json({ session });
  })
);

router.get(
  '/viva',
  asyncHandler(async (req, res) => {
    const sessions = await VivaSession.find({ userId: req.user._id })
      .select('subjectName experiment language status totalScore maxScore createdAt updatedAt')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ sessions });
  })
);

router.get(
  '/viva/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Viva session not found.', 'NOT_FOUND');
    const session = await VivaSession.findOne({ _id: req.params.id, userId: req.user._id });
    if (!session) throw new ApiError(404, 'Viva session not found.', 'NOT_FOUND');
    res.json({ session });
  })
);

router.patch(
  '/viva/:id/answer',
  validate(
    z.object({
      index: z.coerce.number().int().min(0),
      answer: z.string().max(5000).optional().default('')
    })
  ),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Viva session not found.', 'NOT_FOUND');
    const session = await VivaSession.findOne({ _id: req.params.id, userId: req.user._id });
    if (!session) throw new ApiError(404, 'Viva session not found.', 'NOT_FOUND');
    if (session.status === 'completed') throw new ApiError(400, 'This viva session is already completed.', 'SESSION_COMPLETED');

    const question = session.questions[req.body.index];
    if (!question) throw new ApiError(404, 'Question not found.', 'NOT_FOUND');
    question.studentAnswer = req.body.answer;
    await session.save();
    res.json({ session });
  })
);

router.post(
  '/viva/:id/evaluate',
  aiLimiter,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Viva session not found.', 'NOT_FOUND');
    const session = await VivaSession.findOne({ _id: req.params.id, userId: req.user._id });
    if (!session) throw new ApiError(404, 'Viva session not found.', 'NOT_FOUND');

    const qaPairs = session.questions.map((question) => ({
      question: question.question,
      expectedAnswer: question.expectedAnswer,
      studentAnswer: question.studentAnswer
    }));

    const evaluated = await generateJson({
      system:
        'You are a strict but supportive university lab examiner. Evaluate viva answers fairly. Return only JSON matching the requested schema.',
      prompt: vivaEvaluationPrompt({
        subjectName: session.subjectName,
        experiment: session.experiment,
        qaPairs,
        language: session.language
      }),
      schema: vivaEvaluationGeminiSchema,
      validator: vivaEvaluationResultSchema,
      temperature: 0.3
    });

    const byIndex = new Map();
    evaluated.results.forEach((result) => {
      if (!byIndex.has(result.index)) byIndex.set(result.index, result);
    });

    let totalScore = 0;
    let maxScore = 0;

    session.questions.forEach((question, index) => {
      const result = byIndex.get(index);
      const questionMax = result?.maxScore ? Math.min(10, Math.max(1, result.maxScore)) : 10;
      const score = result ? Math.max(0, Math.min(questionMax, result.score)) : 0;
      question.evaluation = {
        score,
        maxScore: questionMax,
        feedback: result?.feedback || (question.studentAnswer ? 'Not evaluated by the AI.' : 'No answer was given.'),
        correctPoints: result?.correctPoints || [],
        missingPoints: result?.missingPoints || (question.studentAnswer ? [] : ['No answer submitted.']),
        correctAnswer: result?.correctAnswer || question.expectedAnswer
      };
      totalScore += score;
      maxScore += questionMax;
    });

    session.totalScore = Math.round(totalScore * 10) / 10;
    session.maxScore = maxScore;
    session.feedback = evaluated.overallFeedback || '';
    session.status = 'completed';
    await session.save();

    await logActivity(
      req.user._id,
      'viva',
      `Completed a viva session (${session.totalScore}/${session.maxScore}).`,
      { vivaId: session._id }
    );

    res.json({ session });
  })
);

router.delete(
  '/viva/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Viva session not found.', 'NOT_FOUND');
    await VivaSession.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.json({ success: true });
  })
);

export default router;
