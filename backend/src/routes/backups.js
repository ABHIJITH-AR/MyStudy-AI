import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Backup } from '../models/Backup.js';
import { Note } from '../models/Note.js';
import { Subject } from '../models/Subject.js';
import { Task } from '../models/Task.js';
import { Question } from '../models/Question.js';
import { User } from '../models/User.js';
import { Notification } from '../models/Notification.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { createBackupSnapshot, restoreBackupSnapshot } from '../services/backup.js';
import { logActivity } from '../services/activity.js';

const router = express.Router();
router.use(requireAuth);

const summary = (backupDoc) => ({
  id: String(backupDoc._id),
  createdAt: backupDoc.createdAt,
  counts: backupDoc.counts,
  sizeBytes: backupDoc.sizeBytes
});

router.get(
  '/status',
  asyncHandler(async (req, res) => {
    const [subjects, notes, tasks, questions, lastBackup] = await Promise.all([
      Subject.countDocuments({ userId: req.user._id }),
      Note.countDocuments({ userId: req.user._id }),
      Task.countDocuments({ userId: req.user._id }),
      Question.countDocuments({ userId: req.user._id }),
      Backup.findOne({ userId: req.user._id }).sort({ createdAt: -1 }).select('counts sizeBytes createdAt').lean()
    ]);

    const user = await User.findById(req.user._id).select('backupSettings');

    res.json({
      settings: user?.backupSettings || {},
      counts: { subjects, notes, tasks, questions },
      lastBackup: lastBackup
        ? summary({ ...lastBackup, _id: lastBackup._id })
        : null
    });
  })
);

router.post(
  '/snapshot',
  asyncHandler(async (req, res) => {
    try {
      const backup = await createBackupSnapshot(req.user._id);
      await logActivity(req.user._id, 'backup', 'Created a cloud backup snapshot.', { backupId: backup._id });
      res.status(201).json({ backup: summary(backup) });
    } catch (error) {
      await User.updateOne({ _id: req.user._id }, { $set: { 'backupSettings.lastSyncError': error.message } });
      throw error;
    }
  })
);

router.get(
  '/list',
  asyncHandler(async (req, res) => {
    const backups = await Backup.find({ userId: req.user._id })
      .select('counts sizeBytes createdAt')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    res.json({ backups: backups.map((backup) => summary(backup)) });
  })
);

router.post(
  '/restore/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Backup not found.', 'NOT_FOUND');
    const counts = await restoreBackupSnapshot(req.user._id, req.params.id);
    await Promise.all([
      logActivity(req.user._id, 'backup', 'Restored a cloud backup snapshot.'),
      Notification.create({
        userId: req.user._id,
        title: 'Backup restored',
        message: `Restored ${counts.notes} notes and ${counts.subjects} subjects from your backup.`,
        type: 'backup'
      })
    ]);
    res.json({ success: true, counts });
  })
);

router.patch(
  '/settings',
  validate(z.object({ autoSync: z.boolean() })),
  asyncHandler(async (req, res) => {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { 'backupSettings.autoSync': req.body.autoSync } },
      { new: true }
    ).select('backupSettings');
    res.json({ settings: user.backupSettings });
  })
);

router.post(
  '/sync',
  asyncHandler(async (req, res) => {
    const now = new Date();
    await User.updateOne(
      { _id: req.user._id },
      { $set: { 'backupSettings.lastSyncedAt': now, 'backupSettings.lastSyncError': null } }
    );
    const [subjects, notes, tasks, questions] = await Promise.all([
      Subject.countDocuments({ userId: req.user._id }),
      Note.countDocuments({ userId: req.user._id }),
      Task.countDocuments({ userId: req.user._id }),
      Question.countDocuments({ userId: req.user._id })
    ]);
    res.json({ syncedAt: now, counts: { subjects, notes, tasks, questions } });
  })
);

router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const [subjects, notes, tasks, questions] = await Promise.all([
      Subject.find({ userId: req.user._id }).lean(),
      Note.find({ userId: req.user._id }).lean(),
      Task.find({ userId: req.user._id }).lean(),
      Question.find({ userId: req.user._id }).lean()
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'MyStudy AI',
      user: { name: req.user.name, email: req.user.email },
      counts: {
        subjects: subjects.length,
        notes: notes.length,
        tasks: tasks.length,
        questions: questions.length
      },
      subjects,
      notes,
      tasks,
      questions
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mystudy-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  })
);

export default router;
