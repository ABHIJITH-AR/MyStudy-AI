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

export const restoreBackupSnapshot = async (userId, backupId) => {
  const backup = await Backup.findOne({ _id: backupId, userId }).lean();
  if (!backup) throw new ApiError(404, 'Backup snapshot not found.', 'NOT_FOUND');

  const { subjects = [], notes = [], tasks = [], questions = [] } = backup.data || {};
  const subjectIdMap = new Map();
  const questionIdMap = new Map();

  await Promise.all([
    Note.deleteMany({ userId }),
    Question.deleteMany({ userId }),
    Task.deleteMany({ userId }),
    Subject.deleteMany({ userId })
  ]);

  const subjectDocs = subjects.map((doc) => {
    const { originalId, rest } = stripDoc(doc);
    const created = new Subject({ ...rest, userId });
    subjectIdMap.set(originalId, created._id);
    return created.toObject();
  });
  if (subjectDocs.length > 0) await Subject.insertMany(subjectDocs);

  const taskDocs = tasks.map((doc) => {
    const { rest } = stripDoc(doc);
    const subjectId = rest.subjectId ? subjectIdMap.get(String(rest.subjectId)) || null : null;
    return { ...rest, userId, subjectId };
  });
  if (taskDocs.length > 0) await Task.insertMany(taskDocs);

  const questionDocs = questions.map((doc) => {
    const { originalId, rest } = stripDoc(doc);
    const subjectId = rest.subjectId ? subjectIdMap.get(String(rest.subjectId)) || null : null;
    const created = new Question({ ...rest, userId, subjectId });
    questionIdMap.set(originalId, created._id);
    return created.toObject();
  });
  if (questionDocs.length > 0) await Question.insertMany(questionDocs);

  const noteDocs = notes.map((doc) => {
    const { rest } = stripDoc(doc);
    const subjectId = rest.subjectId ? subjectIdMap.get(String(rest.subjectId)) || null : null;
    return { ...rest, userId, subjectId, clientId: null };
  });
  if (noteDocs.length > 0) await Note.insertMany(noteDocs);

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
