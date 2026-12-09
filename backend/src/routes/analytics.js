import express from 'express';
import { Subject } from '../models/Subject.js';
import { Note } from '../models/Note.js';
import { Task } from '../models/Task.js';
import { StudySession } from '../models/StudySession.js';
import { Quiz } from '../models/Quiz.js';
import { Flashcard } from '../models/Flashcard.js';
import { RevisionPlan } from '../models/RevisionPlan.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/http.js';
import { startOfDay, addDays, dayKey, lastNDays, formatDayLabel } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const today = startOfDay();
    const monthAgo = addDays(today, -29);

    const [subjects, noteCount, taskCount, openTasks, sessions, quizzes, flashcardDue, totalCards, revisions] = await Promise.all([
      Subject.find({ userId }).select('name color modules progress').lean(),
      Note.countDocuments({ userId, trashed: false }),
      Task.countDocuments({ userId }),
      Task.countDocuments({ userId, completed: false }),
      StudySession.find({ userId, date: { $gte: monthAgo } }).lean(),
      Quiz.find({ userId }).select('title subjectName questions attempts createdAt').sort({ createdAt: -1 }).limit(50).lean(),
      Flashcard.countDocuments({ userId, nextReviewAt: { $lte: new Date() } }),
      Flashcard.countDocuments({ userId }),
      RevisionPlan.find({ userId }).select('items subjectIds').lean()
    ]);

    const daily = lastNDays(14).map((day) => {
      const minutes = sessions.filter((session) => dayKey(session.date) === dayKey(day)).reduce((sum, session) => sum + session.minutes, 0);
      return { date: dayKey(day), label: formatDayLabel(day), minutes };
    });
    const totalMinutes = sessions.reduce((sum, session) => sum + session.minutes, 0);
    const todayMinutes = sessions.filter((session) => dayKey(session.date) === dayKey(today)).reduce((sum, session) => sum + session.minutes, 0);

    const dayMinutes = new Map();
    sessions.forEach((session) => {
      const key = dayKey(session.date);
      dayMinutes.set(key, (dayMinutes.get(key) || 0) + session.minutes);
    });
    let streak = 0;
    for (let i = 0; i < 365; i += 1) {
      const key = dayKey(addDays(today, -i));
      if ((dayMinutes.get(key) || 0) > 0) streak += 1;
      else if (i > 0) break;
      else if (i === 0) continue;
    }

    const allAttempts = quizzes.flatMap((quiz) => quiz.attempts || []);
    const averageScore = allAttempts.length
      ? Math.round(
          allAttempts.reduce((sum, attempt) => sum + (attempt.maxScore ? (attempt.score / attempt.maxScore) * 100 : 0), 0) / allAttempts.length
        )
      : 0;

    const quizBySubject = new Map();
    quizzes.forEach((quiz) => {
      (quiz.attempts || []).forEach((attempt) => {
        const key = (quiz.subjectName || 'General').trim() || 'General';
        if (attempt.maxScore) {
          const current = quizBySubject.get(key) || { total: 0, count: 0 };
          current.total += (attempt.score / attempt.maxScore) * 100;
          current.count += 1;
          quizBySubject.set(key, current);
        }
      });
    });

    const subjectProgress = subjects.map((subject) => {
      const quizStat = quizBySubject.get(subject.name);
      return {
        id: subject._id,
        name: subject.name,
        color: subject.color,
        modules: subject.modules?.length || 0,
        progress: subject.progress || 0,
        quizAverage: quizStat ? Math.round(quizStat.total / quizStat.count) : null
      };
    });

    const revisionTotal = revisions.reduce((sum, plan) => sum + (plan.items?.length || 0), 0);
    const revisionDone = revisions.reduce(
      (sum, plan) => sum + (plan.items || []).filter((item) => item.status === 'completed').length,
      0
    );

    const recentQuizzes = quizzes.slice(0, 5).map((quiz) => {
      const attempts = quiz.attempts || [];
      const last = attempts[attempts.length - 1];
      return {
        id: quiz._id,
        title: quiz.title,
        subjectName: quiz.subjectName,
        questionCount: quiz.questions.length,
        attemptCount: attempts.length,
        lastPercentage: last && last.maxScore ? Math.round((last.score / last.maxScore) * 100) : null,
        createdAt: quiz.createdAt
      };
    });

    res.json({
      overview: {
        subjects: subjects.length,
        notes: noteCount,
        tasks: taskCount,
        openTasks,
        studyMinutes30d: totalMinutes,
        studyMinutesToday: todayMinutes,
        quizAttempts: allAttempts.length,
        averageScore,
        flashcards: totalCards,
        flashcardsDue: flashcardDue,
        streak,
        revisionCompletion: revisionTotal ? Math.round((revisionDone / revisionTotal) * 100) : 0
      },
      daily,
      subjects: subjectProgress.sort((a, b) => b.progress - a.progress),
      weakSubjects: subjectProgress
        .filter((subject) => subject.quizAverage !== null)
        .sort((a, b) => a.quizAverage - b.quizAverage)
        .slice(0, 4),
      recentQuizzes
    });
  })
);

export default router;
