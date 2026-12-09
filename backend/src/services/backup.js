import { Backup } from '../models/Backup.js';
import { Question } from '../models/Question.js';
import { Note } from '../models/Note.js';
import { Subject } from '../models/Subject.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/http.js';

const stripDoc = (doc) => {
  const { _id, userId: _owner, createdAt: _c, updatedAt: _u, __v, ...rest } = doc;
  return { originalId: String(_id), rest };
};

export const createBackupSnapshot = async (userId) => {
  const [subjects, notes, tasks, questions] = await Promise.all([
    Subject.find({ userId }).lean(),
    Note.find({ userId }).lean(),
    Task.find({ userId }).lean(),
    Question.find({ userId }).lean()
  ]);

  const counts = {
    subjects: subjects.length,
    notes: notes.length,
    tasks: tasks.length,
    questions: questions.length
  };
  const data = { subjects, notes, tasks, questions };
  const sizeBytes = Buffer.byteLength(JSON.stringify(data));

  const backup = await Backup.create({ userId, data, counts, sizeBytes });
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        'backupSettings.lastSyncedAt': new Date(),
        'backupSettings.lastSyncError': null
      }
    }
  );
  return backup;
};

// Order matters: subjects first so the other collections can point at them.
const COLLECTIONS = [
  ['subjects', Subject],
  ['tasks', Task],
  ['questions', Question],
  ['notes', Note]
];

const insertAll = async (batches) => {
  for (const [Model, docs] of batches) {
    if (docs.length > 0) await Model.insertMany(docs);
  }
};

export const restoreBackupSnapshot = async (userId, backupId) => {
  const backup = await Backup.findOne({ _id: backupId, userId }).lean();
  if (!backup) throw new ApiError(404, 'Backup snapshot not found.', 'NOT_FOUND');

  const { subjects = [], notes = [], tasks = [], questions = [] } = backup.data || {};

  // Step 1: build and validate every document BEFORE touching the user's current data,
  // so a bad or outdated snapshot can never leave the account half empty.
  const subjectIdMap = new Map();
  const remapSubject = (rest) => (rest.subjectId ? subjectIdMap.get(String(rest.subjectId)) || null : null);

  const subjectDocs = subjects.map((doc) => {
    const { originalId, rest } = stripDoc(doc);
    const created = new Subject({ ...rest, userId });
    subjectIdMap.set(originalId, created._id);
    return created;
  });
  const taskDocs = tasks.map((doc) => {
    const { rest } = stripDoc(doc);
    return new Task({ ...rest, userId, subjectId: remapSubject(rest) });
  });
  const questionDocs = questions.map((doc) => {
    const { rest } = stripDoc(doc);
    return new Question({ ...rest, userId, subjectId: remapSubject(rest) });
  });
  const noteDocs = notes.map((doc) => {
    const { rest } = stripDoc(doc);
    return new Note({ ...rest, userId, subjectId: remapSubject(rest), clientId: null });
  });

  try {
    await Promise.all([...subjectDocs, ...taskDocs, ...questionDocs, ...noteDocs].map((doc) => doc.validate()));
  } catch (error) {
    throw new ApiError(
      422,
      'This backup contains data that can no longer be restored. Your current data was not changed.',
      'BACKUP_INVALID',
      [{ message: error.message }]
    );
  }

  const incoming = [
    [Subject, subjectDocs.map((doc) => doc.toObject())],
    [Task, taskDocs.map((doc) => doc.toObject())],
    [Question, questionDocs.map((doc) => doc.toObject())],
    [Note, noteDocs.map((doc) => doc.toObject())]
  ];

  // Step 2: keep what the user has now, so it can be put back if the restore fails part-way.
  const previous = await Promise.all(COLLECTIONS.map(([, Model]) => Model.find({ userId }).lean()));
  const outgoing = COLLECTIONS.map(([, Model], index) => [Model, previous[index]]);

  const clearAll = () => Promise.all(COLLECTIONS.map(([, Model]) => Model.deleteMany({ userId })));

  // Step 3: replace the data, rolling back on any failure.
  try {
    await clearAll();
    await insertAll(incoming);
  } catch (error) {
    let rolledBack = true;
    try {
      await clearAll();
      await insertAll(outgoing);
    } catch (rollbackError) {
      rolledBack = false;
      console.error('[backup] Rollback after failed restore also failed:', rollbackError.message);
    }
    console.error('[backup] Restore failed:', error.message);
    throw new ApiError(
      500,
      rolledBack
        ? 'The restore failed, so your previous data was put back. Nothing was lost.'
        : 'The restore failed and your previous data could not be fully put back. Please contact support before making changes.',
      'BACKUP_RESTORE_FAILED'
    );
  }

  await User.updateOne(
    { _id: userId },
    { $set: { 'backupSettings.lastSyncedAt': new Date(), 'backupSettings.lastSyncError': null } }
  );

  return {
    subjects: subjectDocs.length,
    notes: noteDocs.length,
    tasks: taskDocs.length,
    questions: questionDocs.length
  };
};
