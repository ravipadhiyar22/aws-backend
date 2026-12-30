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
  it('returns 429 with Retry-After and JSON error body after limit is exceeded', async () => {
    const app = express();
    const limiter = createRateLimiter({
      identifier: 'test-ip',
      windowMs: 60_000,
      max: 2,
      message: 'Too many requests',
    });

    app.use('/api', limiter);
    app.get('/api/items', (_req, res) => {
      res.json({ ok: true });
    });

    await request(app).get('/api/items').expect(200);
    await request(app).get('/api/items').expect(200);

    const blocked = await request(app).get('/api/items').expect(429);
    expect(blocked.body.error).toBe('Too many requests');
    expect(blocked.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect(blocked.headers['ratelimit']).toBeDefined();
  });

  it('keys login by IP + email so one locked email does not block other emails', async () => {
    const app = express();
    app.use(express.json());

    const loginLimiter = createRateLimiter({
      identifier: 'test-login',
      windowMs: 60_000,
      max: 2,
      keyBy: 'ipAndEmail',
      skipSuccess: true,
      message: 'Too many failed logins',
    });

    app.post('/login', loginLimiter, (req, res) => {
      if (req.body.password === 'correct') {
        res.json({ ok: true });
        return;
      }
      res.status(401).json({ error: 'Invalid credentials' });
    });

    // Successful login should not count toward the limit.
    await request(app)
      .post('/login')
      .send({ email: 'alice@example.com', password: 'correct' })
      .expect(200);

    await request(app)
      .post('/login')
      .send({ email: 'alice@example.com', password: 'wrong' })
      .expect(401);
    await request(app)
      .post('/login')
      .send({ email: 'alice@example.com', password: 'wrong' })
      .expect(401);

    await request(app)
      .post('/login')
      .send({ email: 'alice@example.com', password: 'wrong' })
      .expect(429);

    // A different email from the same IP should still be allowed.
    await request(app)
      .post('/login')
      .send({ email: 'bob@example.com', password: 'wrong' })
      .expect(401);
  });

  it('keys authenticated routes by user ID when keyBy is userOrIp', async () => {
    const app = express();
    const userLimiter = createRateLimiter({
      identifier: 'test-user',
      windowMs: 60_000,
      max: 1,
      keyBy: 'userOrIp',
      message: 'User limit exceeded',
    });

    app.use((req, _res, next) => {
      const id = Number(req.headers['x-test-user-id'] || 1);
      req.user = { id, email: `u${id}@example.com`, role: 'admin' };
      next();
    });
    app.post('/write', userLimiter, (_req, res) => res.json({ ok: true }));

    await request(app).post('/write').set('x-test-user-id', '1').expect(200);
    await request(app).post('/write').set('x-test-user-id', '1').expect(429);
    await request(app).post('/write').set('x-test-user-id', '2').expect(200);
  });

  it('never rate limits /health or OPTIONS requests', async () => {
    const app = express();
    const limiter = createRateLimiter({
      identifier: 'test-skip',
      windowMs: 60_000,
      max: 1,
      message: 'Blocked',
    });

    app.use(limiter);
    app.get('/health', (_req, res) => res.json({ status: 'ok' }));
    app.options('/api/test', (_req, res) => res.sendStatus(204));

    await request(app).get('/health').expect(200);
    await request(app).get('/health').expect(200);
    await request(app).options('/api/test').expect(204);
    await request(app).options('/api/test').expect(204);
  });
});
