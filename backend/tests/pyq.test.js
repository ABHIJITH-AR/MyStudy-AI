import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';

// These tests cover the PYQ routes without a database: the model and GridFS storage are replaced
// with in-memory fakes, everything else (multer, validation, error handling) is the real code.
const state = vi.hoisted(() => ({
  papers: [],
  files: new Map(),
  failCreate: false,
  selects: [],
  nextId: 1
}));

const hex = (n) => n.toString(16).padStart(24, '0');

vi.mock('../src/middleware/auth.js', () => ({
  requireAuth: (req, res, next) => {
    req.user = { _id: '507f1f77bcf86cd799439011' };
    next();
  }
}));

vi.mock('../src/services/activity.js', () => ({ logActivity: vi.fn(async () => {}) }));

vi.mock('../src/services/storage.js', () => ({
  uploadBuffer: vi.fn(async ({ buffer }) => {
    const id = hex(state.nextId++);
    state.files.set(id, Buffer.from(buffer));
    return id;
  }),
  deleteFile: vi.fn(async (id) => {
    state.files.delete(String(id));
  }),
  pipeFile: vi.fn((id, res, { mime, filename }) => {
    const content = state.files.get(String(id));
    if (!content) return res.status(404).end();
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.end(content);
  })
}));

vi.mock('../src/models/PyqPaper.js', () => ({
  PyqPaper: {
    async create(doc) {
      if (state.failCreate) throw new Error('db down');
      const saved = { ...doc, _id: hex(state.nextId++) };
      state.papers.push(saved);
      return saved;
    },
    find() {
      const query = {
        select(selection) {
          state.selects.push(selection);
          return query;
        },
        sort: () => query,
        lean: async () => state.papers.map((paper) => ({ ...paper }))
      };
      return query;
    },
    async findOne({ _id }) {
      return state.papers.find((paper) => String(paper._id) === String(_id)) || null;
    },
    async deleteOne({ _id }) {
      state.papers = state.papers.filter((paper) => String(paper._id) !== String(_id));
    }
  }
}));

const { default: pyqRouter } = await import('../src/routes/pyq.js');
const { errorHandler } = await import('../src/middleware/error.js');
const storage = await import('../src/services/storage.js');

const app = express();
app.use(express.json());
app.use('/api/pyq', pyqRouter);
app.use(errorHandler);

const pdf = Buffer.from('%PDF-1.4 fake question paper');

const upload = (overrides = {}) => {
  const fields = { subjectName: 'Operating Systems', year: '2023', ...overrides };
  let req = request(app).post('/api/pyq').attach('file', pdf, { filename: 'os-2023.pdf', contentType: 'application/pdf' });
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) req = req.field(key, value);
  }
  return req;
};

beforeEach(() => {
  state.papers = [];
  state.files.clear();
  state.failCreate = false;
  state.selects = [];
  state.nextId = 1;
  vi.clearAllMocks();
});

describe('PYQ papers are stored in GridFS, not on local disk', () => {
  it('uploads a PDF and records a fileId with no server path', async () => {
    const res = await upload();
    expect(res.status).toBe(201);
    expect(storage.uploadBuffer).toHaveBeenCalledTimes(1);
    const { file } = res.body.paper;
    expect(file.fileId).toBeTruthy();
    expect(file.path).toBeUndefined();
    expect(file.storedName).toBeUndefined();
    expect(state.files.get(String(file.fileId)).equals(pdf)).toBe(true);
  });

  it('stores nothing when the paper details are invalid', async () => {
    const res = await upload({ year: undefined });
    expect(res.status).toBe(400);
    expect(storage.uploadBuffer).not.toHaveBeenCalled();
    expect(state.files.size).toBe(0);
  });

  it('rejects files that are not PDFs', async () => {
    const res = await request(app)
      .post('/api/pyq')
      .attach('file', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' })
      .field('subjectName', 'OS')
      .field('year', '2023');
    expect(res.status).toBe(400);
    expect(storage.uploadBuffer).not.toHaveBeenCalled();
  });

  it('removes the stored file if the record cannot be saved', async () => {
    state.failCreate = true;
    const res = await upload();
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(storage.deleteFile).toHaveBeenCalledTimes(1);
    expect(state.files.size).toBe(0);
  });

  it('downloads a GridFS paper as an attachment', async () => {
    const created = await upload();
    const res = await request(app).get(`/api/pyq/${created.body.paper._id}/download`).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['content-disposition']).toContain('os-2023.pdf');
    expect(res.body.equals(pdf)).toBe(true);
  });

  it('deletes the GridFS file together with the paper', async () => {
    const created = await upload();
    const fileId = String(created.body.paper.file.fileId);
    const res = await request(app).delete(`/api/pyq/${created.body.paper._id}`);
    expect(res.status).toBe(200);
    expect(state.files.has(fileId)).toBe(false);
    expect(state.papers).toHaveLength(0);
  });

  it('does not expose server file paths in the list response', async () => {
    await upload();
    const res = await request(app).get('/api/pyq');
    expect(res.status).toBe(200);
    expect(state.selects).toContain('-file.path -file.storedName');
  });
});

describe('Papers uploaded before the move (legacy disk files)', () => {
  it('still downloads a legacy paper while its file exists on disk', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyq-legacy-'));
    const legacyPath = path.join(dir, 'old.pdf');
    fs.writeFileSync(legacyPath, pdf);
    state.papers.push({
      _id: hex(900),
      userId: '507f1f77bcf86cd799439011',
      file: { fileName: 'old-paper.pdf', storedName: 'old.pdf', path: legacyPath, mime: 'application/pdf' }
    });
    const res = await request(app).get(`/api/pyq/${hex(900)}/download`).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.body.equals(pdf)).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reports FILE_MISSING when a legacy file is gone from disk', async () => {
    state.papers.push({
      _id: hex(901),
      userId: '507f1f77bcf86cd799439011',
      file: { fileName: 'lost.pdf', path: '/definitely/not/here.pdf', mime: 'application/pdf' }
    });
    const res = await request(app).get(`/api/pyq/${hex(901)}/download`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('FILE_MISSING');
  });
});
