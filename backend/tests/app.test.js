import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { buildRevisionSchedule } from '../src/services/revision.js';

describe('MyStudy AI API & Frontend routes', () => {
  it('GET /api/health returns service status JSON', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(['connected', 'disconnected']).toContain(res.body.db);
    expect(typeof res.body.aiConfigured).toBe('boolean');
    expect(typeof res.body.mailConfigured).toBe('boolean');
  });

  it('GET /api/auth/config returns verification flags', async () => {
    const res = await request(app).get('/api/auth/config');
    expect(res.status).toBe(200);
    expect(typeof res.body.verificationRequired).toBe('boolean');
    expect(typeof res.body.mailConfigured).toBe('boolean');
  });

  it('GET /api/unknown-route returns 404 JSON', async () => {
    const res = await request(app).get('/api/unknown-route');
    expect(res.status).toBe(404);
  });

  it('protected endpoints reject unauthenticated requests with 401', async () => {
    const endpoints = [
      '/api/dashboard',
      '/api/subjects',
      '/api/pyq',
      '/api/revision/plans',
      '/api/search?q=test',
      '/api/backups/status',
      '/api/users/sessions'
    ];
    for (const url of endpoints) {
      const res = await request(app).get(url);
      expect(res.status).toBe(401);
    }
  });

  it('serves all core and app HTML pages plus PWA assets', async () => {
    const pages = [
      '/',
      '/login.html',
      '/register.html',
      '/manifest.webmanifest',
      '/assets/icons/logo.jpeg',
      '/app/dashboard.html',
      '/app/pyq.html',
      '/app/revision.html',
      '/app/search.html',
      '/app/backup.html',
      '/app/profile.html'
    ];
    for (const path of pages) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
    }
  });
});

describe('Revision schedule builder', () => {
  it('distributes subject modules across days before exam date', () => {
    const examDate = new Date(Date.now() + 5 * 86400000);
    const items = buildRevisionSchedule({
      subjects: [
        {
          _id: '507f1f77bcf86cd799439011',
          name: 'Operating Systems',
          modules: [
            { name: 'Module 1', topics: [{ title: 'Processes' }, { title: 'Threads' }] },
            { name: 'Module 2', topics: [{ title: 'Scheduling' }] }
          ]
        }
      ],
      examDate,
      dailyMinutes: 60
    });
    expect(items).toHaveLength(2);
    expect(items[0].subjectName).toBe('Operating Systems');
    expect(items[0].targetMinutes).toBe(60);
    expect(items[1].moduleName).toBe('Module 2');
  });
});
