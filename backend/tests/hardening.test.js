import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';

const loadEnv = async (vars) => {
  vi.resetModules();
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return import('../src/config/env.js');
};

const originalEnv = { ...process.env };

afterEach(() => {
  vi.resetModules();
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  Object.assign(process.env, originalEnv);
});

describe('JWT secret guard', () => {
  it('refuses to start in production without a secret', async () => {
    await expect(loadEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: undefined })).rejects.toThrow(/JWT_ACCESS_SECRET/);
  });

  it('refuses the public placeholder secrets in production', async () => {
    await expect(
      loadEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'replace-with-a-long-random-string' })
    ).rejects.toThrow(/JWT_ACCESS_SECRET/);
    await expect(
      loadEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'mystudy-dev-access-secret-change-me' })
    ).rejects.toThrow(/JWT_ACCESS_SECRET/);
  });

  it('refuses a short secret in production', async () => {
    await expect(loadEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'too-short' })).rejects.toThrow(/JWT_ACCESS_SECRET/);
  });

  it('accepts a long private secret in production', async () => {
    const mod = await loadEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'x'.repeat(48) });
    expect(mod.env.isProd).toBe(true);
  });

  it('still allows the dev default outside production', async () => {
    const mod = await loadEnv({ NODE_ENV: 'test', JWT_ACCESS_SECRET: undefined });
    expect(mod.env.JWT_ACCESS_SECRET).toBeTruthy();
  });
});

describe('TRUST_PROXY parsing', () => {
  it('defaults to one hop in production and none elsewhere', async () => {
    expect((await loadEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'x'.repeat(48), TRUST_PROXY: undefined })).env.TRUST_PROXY).toBe(1);
    expect((await loadEnv({ NODE_ENV: 'test', TRUST_PROXY: undefined })).env.TRUST_PROXY).toBe(false);
  });

  it('parses numbers, booleans and named values', async () => {
    expect((await loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '2' })).env.TRUST_PROXY).toBe(2);
    expect((await loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '0' })).env.TRUST_PROXY).toBe(false);
    expect((await loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'true' })).env.TRUST_PROXY).toBe(true);
    expect((await loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'loopback' })).env.TRUST_PROXY).toBe('loopback');
  });
});

describe('Auth rate limiting', () => {
  const freshApp = async (vars = {}) => {
    vi.resetModules();
    // mongoose is a shared singleton, so models compiled by an earlier import must be cleared first.
    const { default: mongoose } = await import('mongoose');
    for (const name of mongoose.modelNames()) mongoose.deleteModel(name);
    process.env.NODE_ENV = 'test';
    for (const [key, value] of Object.entries(vars)) process.env[key] = value;
    return (await import('../src/app.js')).app;
  };

  it('does not rate limit /api/auth/me, which runs on every page load', async () => {
    const app = await freshApp();
    let limited = 0;
    for (let i = 0; i < 80; i += 1) {
      const res = await request(app).get('/api/auth/me');
      if (res.status === 429) limited += 1;
      expect(res.status === 401 || res.status === 429).toBe(true);
    }
    expect(limited).toBe(0);
  });

  it('does not rate limit /api/auth/refresh', async () => {
    const app = await freshApp();
    for (let i = 0; i < 80; i += 1) {
      const res = await request(app).post('/api/auth/refresh');
      expect(res.status).toBe(401);
    }
  });

  it('still rate limits login attempts', async () => {
    const app = await freshApp();
    let lastStatus = 0;
    for (let i = 0; i < 65; i += 1) {
      lastStatus = (await request(app).post('/api/auth/login').send({})).status;
    }
    expect(lastStatus).toBe(429);
  });

  it('gives each client IP its own login bucket behind a trusted proxy', async () => {
    const app = await freshApp({ TRUST_PROXY: '1' });
    for (let i = 0; i < 65; i += 1) {
      await request(app).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.7').send({});
    }
    const blocked = await request(app).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.7').send({});
    const other = await request(app).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.9').send({});
    expect(blocked.status).toBe(429);
    expect(other.status).not.toBe(429);
  });
});
