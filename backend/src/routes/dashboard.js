import express from 'express';
import { Subject } from '../models/Subject.js';
import { Note } from '../models/Note.js';
import { Task } from '../models/Task.js';
import { StudySession } from '../models/StudySession.js';
import { RevisionPlan } from '../models/RevisionPlan.js';
import { Activity } from '../models/Activity.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/http.js';
import { dayKey, lastNDays, startOfDay, formatDayLabel } from '../utils/helpers.js';
import { subjectProgress } from '../utils/progress.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const weekDays = lastNDays(7);
    const weekStart = startOfDay(weekDays[0]);
    const todayKey = dayKey(new Date());

    const [subjects, totalNotes, weekNotes, weekSessions, tasks, recentActivity, plans, sessions90] = await Promise.all([
      Subject.find({ userId }).lean(),
      Note.countDocuments({ userId }),
      Note.find({ userId, createdAt: { $gte: weekStart } }).select('createdAt').lean(),
      StudySession.find({ userId, date: { $gte: weekStart } }).select('minutes date createdAt').lean(),
      Task.find({ userId }).select('title completed dueDate completedAt').lean(),
      Activity.find({ userId }).sort({ createdAt: -1 }).limit(8).lean(),
      RevisionPlan.find({ userId }).lean(),
      StudySession.find({ userId, date: { $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } })
        .select('minutes date')
        .lean()
    ]);

    const totalStudyMinutes = sessions90.reduce((sum, session) => sum + (session.minutes || 0), 0);

    const notesByDay = new Map();
    weekNotes.forEach((note) => {
      const key = dayKey(note.createdAt);
      notesByDay.set(key, (notesByDay.get(key) || 0) + 1);
    });

    const sessionsByDay = new Map();
    weekSessions.forEach((session) => {
      const key = dayKey(session.date);
      const entry = sessionsByDay.get(key) || { minutes: 0, count: 0 };
      entry.minutes += session.minutes || 0;
      entry.count += 1;
      sessionsByDay.set(key, entry);
    });

    const weeklyStudy = weekDays.map((day) => {
      const key = dayKey(day);
      return {
        date: key,
        label: formatDayLabel(day),
        minutes: sessionsByDay.get(key)?.minutes || 0
      };
    });

    const studyActivity = weekDays.map((day) => {
      const key = dayKey(day);
      return {
        date: key,
        label: formatDayLabel(day),
        notes: notesByDay.get(key) || 0,
        sessions: sessionsByDay.get(key)?.count || 0
      };
    });

    const subjectProgressData = subjects
      .map((subject) => {
        const progress = subjectProgress(subject);
        return { id: String(subject._id), name: subject.name, color: subject.color, progress: progress.progress };
      })
      .sort((a, b) => b.progress - a.progress)
      .slice(0, 6);

    const todayStart = startOfDay(new Date());
    const upcomingItems = [];
    plans.forEach((plan) => {
      (plan.items || []).forEach((item) => {
        if (item.status !== 'pending') return;
        const itemDay = startOfDay(item.date);
        if (itemDay < todayStart) return;
        upcomingItems.push({
          id: String(item._id),
          planId: String(plan._id),
          planTitle: plan.title,
          date: item.date,
          subjectId: item.subjectId,
          subjectName: item.subjectName,
          moduleName: item.moduleName,
          topics: item.topics,
          targetMinutes: item.targetMinutes
        });
      });
    });
    upcomingItems.sort((a, b) => new Date(a.date) - new Date(b.date));

    const todayKeyLocal = todayKey;
    const todayMinutes = sessionsByDay.get(todayKeyLocal)?.minutes || 0;
    const todayNotes = notesByDay.get(todayKeyLocal) || 0;
    const todayRevision = upcomingItems.filter((item) => dayKey(item.date) === todayKeyLocal).length;

    const completedTasks = tasks.filter((task) => task.completed).length;
    const pendingTasks = tasks.length - completedTasks;
    const completedTasksToday = tasks.filter(
      (task) => task.completed && task.completedAt && dayKey(task.completedAt) === todayKeyLocal
    ).length;

    // Study streak (consecutive days ending today or yesterday)
    const activeDays = new Set();
    sessions90.forEach((session) => {
      if ((session.minutes || 0) > 0) activeDays.add(dayKey(session.date));
    });
    let streak = 0;
    const cursor = startOfDay(new Date());
    if (!activeDays.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (activeDays.has(dayKey(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    res.json({
      stats: {
        subjects: subjects.length,
        notes: totalNotes,
        studyMinutes: totalStudyMinutes,
        completedTasks,
        pendingTasks,
        streak
      },
      today: {
        studyMinutes: todayMinutes,
        notesCreated: todayNotes,
        revisionItems: todayRevision,
        completedTasks: completedTasksToday
      },
      weeklyStudy,
      subjectProgress: subjectProgressData,
      studyActivity,
      upcomingRevision: upcomingItems.slice(0, 6),
      recentActivity
    });
  })
);

export default router;
