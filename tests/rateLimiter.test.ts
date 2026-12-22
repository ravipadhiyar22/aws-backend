import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/testdb';
  process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
});

import { createRateLimiter } from '../src/middleware/rateLimiter.js';

describe('Rate limiter middleware', () => {
  it('sets standard draft-8 headers and returns 429 JSON once limit is exceeded', async () => {
    const app = express();
    app.use(
      createRateLimiter({
        identifier: 'test-basic',
        windowMs: 60_000,
        maxRequests: 2,
        message: 'Too many test requests',
        enabled: true,
      }),
    );
    app.get('/items', (_req, res) => {
      res.json({ ok: true });
    });

    const firstResponse = await request(app).get('/items');
    expect(firstResponse.status).toBe(200);
    expect(firstResponse.headers['ratelimit']).toBeDefined();
    expect(firstResponse.headers['ratelimit-policy']).toBeDefined();
    expect(firstResponse.headers['x-ratelimit-limit']).toBeUndefined();

    const secondResponse = await request(app).get('/items');
    expect(secondResponse.status).toBe(200);

    const blockedResponse = await request(app).get('/items');
    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.headers['retry-after']).toBeDefined();
    expect(blockedResponse.body).toEqual({
      error: 'Too many test requests',
      retryAfterSeconds: expect.any(Number),
    });
  });

  it('skips OPTIONS preflight requests and /health probes', async () => {
    const app = express();
    app.use(
      createRateLimiter({
        identifier: 'test-skip',
        windowMs: 60_000,
        maxRequests: 1,
        message: 'Blocked',
        enabled: true,
      }),
    );
    app.get('/health', (_req, res) => res.json({ status: 'ok' }));
    app.options('/items', (_req, res) => res.status(204).end());
    app.get('/items', (_req, res) => res.json({ ok: true }));

    expect((await request(app).get('/health')).status).toBe(200);
    expect((await request(app).get('/health')).status).toBe(200);
    expect((await request(app).options('/items')).status).toBe(204);
    expect((await request(app).options('/items')).status).toBe(204);

    expect((await request(app).get('/items')).status).toBe(200);
    expect((await request(app).get('/items')).status).toBe(429);
  });

  it('bypasses rate limiting when disabled', async () => {
    const app = express();
    app.use(
      createRateLimiter({
        identifier: 'test-disabled',
        windowMs: 60_000,
        maxRequests: 1,
        message: 'Blocked',
        enabled: false,
      }),
    );
    app.get('/items', (_req, res) => res.json({ ok: true }));

    expect((await request(app).get('/items')).status).toBe(200);
    expect((await request(app).get('/items')).status).toBe(200);
    expect((await request(app).get('/items')).status).toBe(200);
  });

  it('only counts failed requests when skipSuccessfulRequests is true', async () => {
    const app = express();
    app.use(
      createRateLimiter({
        identifier: 'test-login',
        windowMs: 60_000,
        maxRequests: 2,
        message: 'Too many failed logins',
        skipSuccessfulRequests: true,
        enabled: true,
      }),
    );
    app.post('/login', (req, res) => {
      const shouldSucceed = req.query.ok === 'true';
      res.status(shouldSucceed ? 200 : 401).json({ ok: shouldSucceed });
    });

    expect((await request(app).post('/login?ok=true')).status).toBe(200);
    expect((await request(app).post('/login?ok=true')).status).toBe(200);
    expect((await request(app).post('/login?ok=true')).status).toBe(200);

    expect((await request(app).post('/login?ok=false')).status).toBe(401);
    expect((await request(app).post('/login?ok=false')).status).toBe(401);
    expect((await request(app).post('/login?ok=false')).status).toBe(429);
  });

  it('isolates limits per authenticated user ID when keyStrategy is userOrIp', async () => {
    const app = express();
    app.use((req, _res, next) => {
      const userIdHeader = req.headers['x-test-user-id'];
      if (typeof userIdHeader === 'string') {
        req.user = {
          id: Number(userIdHeader),
          email: `user${userIdHeader}@example.com`,
          role: 'admin',
        };
      }
      next();
    });
    app.use(
      createRateLimiter({
        identifier: 'test-user-key',
        windowMs: 60_000,
        maxRequests: 1,
        message: 'User limit reached',
        keyStrategy: 'userOrIp',
        enabled: true,
      }),
    );
    app.post('/upload', (_req, res) => res.json({ ok: true }));

    expect((await request(app).post('/upload').set('x-test-user-id', '1')).status).toBe(200);
    expect((await request(app).post('/upload').set('x-test-user-id', '1')).status).toBe(429);

    // A different authenticated user on the same IP gets their own quota.
    expect((await request(app).post('/upload').set('x-test-user-id', '2')).status).toBe(200);
  });
});
