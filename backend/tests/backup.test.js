import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { Backup } from '../src/models/Backup.js';
import { Note } from '../src/models/Note.js';
import { Subject } from '../src/models/Subject.js';
import { Task } from '../src/models/Task.js';
import { Question } from '../src/models/Question.js';
import { User } from '../src/models/User.js';
import { restoreBackupSnapshot } from '../src/services/backup.js';

// The restore is exercised against real Mongoose models (so validation is real) with the database
// calls replaced by an in-memory store. This checks the safety behaviour: validate first, delete
// only afterwards, and put the old data back if inserting fails.
const userId = new mongoose.Types.ObjectId();
const backupId = new mongoose.Types.ObjectId();
const models = { subjects: Subject, tasks: Task, questions: Question, notes: Note };

let db;
let calls;
let failInsertOn;

const lean = (docs) => docs.map((doc) => ({ ...doc }));

const fakeDatabase = () => {
  db = { subjects: [], tasks: [], questions: [], notes: [] };
  calls = [];
  failInsertOn = null;

  for (const [key, Model] of Object.entries(models)) {
    vi.spyOn(Model, 'find').mockImplementation(() => ({ lean: async () => lean(db[key]) }));
    vi.spyOn(Model, 'deleteMany').mockImplementation(async () => {
      calls.push(`delete:${key}`);
      db[key] = [];
    });
    vi.spyOn(Model, 'insertMany').mockImplementation(async (docs) => {
      calls.push(`insert:${key}`);
      if (failInsertOn === key) {
        failInsertOn = null; // fail only once, so the rollback itself can succeed
        throw new Error(`insert into ${key} failed`);
      }
      db[key].push(...docs);
      return docs;
    });
  }
  vi.spyOn(User, 'updateOne').mockResolvedValue({});
};

const withBackup = (data) => {
  vi.spyOn(Backup, 'findOne').mockReturnValue({
    lean: async () => ({ _id: backupId, userId, data })
  });
};

const subjectDoc = (name) => ({ _id: new mongoose.Types.ObjectId(), userId, name, code: 'CS', semester: '5' });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fakeDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('restoreBackupSnapshot', () => {
  it('replaces current data with the backup and re-links subjects', async () => {
    const subject = subjectDoc('Operating Systems');
    db.notes = [{ _id: new mongoose.Types.ObjectId(), userId, title: 'old note' }];
    withBackup({
      subjects: [subject],
      notes: [{ _id: new mongoose.Types.ObjectId(), userId, title: 'restored note', subjectId: subject._id }],
      tasks: [],
      questions: []
    });

    const counts = await restoreBackupSnapshot(userId, backupId);

    expect(counts).toEqual({ subjects: 1, notes: 1, tasks: 0, questions: 0 });
    expect(db.notes).toHaveLength(1);
    expect(db.notes[0].title).toBe('restored note');
    expect(String(db.notes[0].subjectId)).toBe(String(db.subjects[0]._id));
    expect(String(db.notes[0].subjectId)).not.toBe(String(subject._id));
  });

  it('leaves current data untouched when the backup contains invalid data', async () => {
    const existing = [{ _id: new mongoose.Types.ObjectId(), userId, title: 'keep me' }];
    db.notes = [...existing];
    withBackup({
      subjects: [],
      tasks: [],
      questions: [],
      notes: [{ _id: new mongoose.Types.ObjectId(), userId, title: 'bad note', color: 'not-a-colour' }]
    });

    await expect(restoreBackupSnapshot(userId, backupId)).rejects.toMatchObject({ status: 422, code: 'BACKUP_INVALID' });

    expect(calls.some((call) => call.startsWith('delete:'))).toBe(false);
    expect(db.notes).toEqual(existing);
  });

  it('puts the previous data back when inserting fails part-way', async () => {
    const previousSubject = subjectDoc('Previous subject');
    const previousNote = { _id: new mongoose.Types.ObjectId(), userId, title: 'previous note' };
    db.subjects = [previousSubject];
    db.notes = [previousNote];
    withBackup({
      subjects: [subjectDoc('Incoming subject')],
      tasks: [],
      questions: [],
      notes: [{ _id: new mongoose.Types.ObjectId(), userId, title: 'incoming note' }]
    });
    failInsertOn = 'notes';

    await expect(restoreBackupSnapshot(userId, backupId)).rejects.toMatchObject({
      status: 500,
      code: 'BACKUP_RESTORE_FAILED'
    });

    expect(db.subjects.map((subject) => subject.name)).toEqual(['Previous subject']);
    expect(db.notes.map((note) => note.title)).toEqual(['previous note']);
  });

  it('reports 404 for an unknown backup without deleting anything', async () => {
    vi.spyOn(Backup, 'findOne').mockReturnValue({ lean: async () => null });
    await expect(restoreBackupSnapshot(userId, backupId)).rejects.toMatchObject({ status: 404 });
    expect(calls).toEqual([]);
  });
});
