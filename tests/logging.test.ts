import { Writable } from 'node:stream';
import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/testdb';
  process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
});

import { buildLoggerOptions } from '../src/config/logger.js';
import {
  requestLogger,
  resolveRoutePattern,
} from '../src/middleware/requestLogger.js';

describe('Phase A: Logger foundation', () => {
  it('redacts sensitive fields such as password and token', () => {
    const chunks: string[] = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      },
    });

    const testLogger = pino(buildLoggerOptions('info'), memoryStream);
    testLogger.info(
      {
        userId: 42,
        password: 'super-secret-password',
        token: 'jwt-secret-token',
      },
      'auth.test.redaction',
    );

    const output = chunks.join('');
    expect(output).not.toContain('super-secret-password');
    expect(output).not.toContain('jwt-secret-token');
    expect(output).toContain('[Redacted]');
    expect(output).toContain('"userId":42');
  });
});

describe('Phase B: Request logging & X-Request-Id', () => {
  it('reuses incoming X-Request-Id from Nginx and echoes it in the response', async () => {
    const app = express();
    app.use(requestLogger);
    app.get('/api/products/:slug', (req, res) => {
      res.json({
        reqId: req.id,
        route: resolveRoutePattern(req, 200),
      });
    });

    const res = await request(app)
      .get('/api/products/blue-shirt?secretQuery=ignore')
      .set('X-Request-Id', 'nginx-req-id-12345')
      .expect(200);

    expect(res.headers['x-request-id']).toBe('nginx-req-id-12345');
    expect(res.body.reqId).toBe('nginx-req-id-12345');
    expect(res.body.route).toBe('/api/products/:slug');
  });

  it('generates a UUID X-Request-Id when header is missing', async () => {
    const app = express();
    app.use(requestLogger);
    app.get('/api/ping', (req, res) => {
      res.json({ reqId: req.id });
    });

    const res = await request(app).get('/api/ping').expect(200);

    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.reqId).toBe(res.headers['x-request-id']);
  });
});
