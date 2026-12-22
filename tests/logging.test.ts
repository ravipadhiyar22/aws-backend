import { Writable } from 'node:stream';
import express, { Request, Response } from 'express';
import pino from 'pino';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockQuery } = vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/testdb';
  process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
  process.env.SLOW_QUERY_THRESHOLD_MS = '1';
  return { mockQuery: vi.fn() };
});

vi.mock('../src/db/pool.js', () => ({
  pool: {
    query: mockQuery,
    on: vi.fn(),
    end: vi.fn(),
  },
}));

import { buildLoggerOptions, logger } from '../src/config/logger.js';
import { executeQuery } from '../src/db/query.js';
import { globalErrorHandler } from '../src/middleware/errorHandler.js';
import {
  requestLogger,
  resolveRoutePattern,
} from '../src/middleware/requestLogger.js';

describe('Structured logging & request tracing', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('generates X-Request-Id when missing and preserves incoming Nginx X-Request-Id', async () => {
    const app = express();
    app.use(requestLogger);
    app.get('/ping', (_req: Request, res: Response) => {
      res.json({ ok: true });
    });

    const generatedResponse = await request(app).get('/ping');
    expect(generatedResponse.status).toBe(200);
    expect(generatedResponse.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);

    const echoedResponse = await request(app)
      .get('/ping')
      .set('X-Request-Id', 'nginx-req-abc123');
    expect(echoedResponse.status).toBe(200);
    expect(echoedResponse.headers['x-request-id']).toBe('nginx-req-abc123');
  });

  it('returns clean 500 JSON with requestId and no stack trace from globalErrorHandler', async () => {
    const app = express();
    app.use(requestLogger);
    app.get('/boom', () => {
      throw new Error('database exploded');
    });
    app.use(globalErrorHandler);

    const errorResponse = await request(app)
      .get('/boom')
      .set('X-Request-Id', 'err-trace-42');

    expect(errorResponse.status).toBe(500);
    expect(errorResponse.body).toEqual({
      error: 'Internal server error',
      requestId: 'err-trace-42',
    });
    expect(JSON.stringify(errorResponse.body)).not.toContain('database exploded');
    expect(JSON.stringify(errorResponse.body)).not.toContain('stack');
  });

  it('redacts sensitive fields in JSON output', () => {
    const capturedChunks: string[] = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        capturedChunks.push(chunk.toString());
        callback();
      },
    });

    const testLogger = pino(
      buildLoggerOptions({ level: 'info', usePrettyPrint: false }),
      memoryStream,
    );

    testLogger.info(
      {
        password: 'super-secret-password',
        token: 'jwt-secret-token',
        cookie: 'token=abc',
        req: {
          headers: {
            authorization: 'Bearer top-secret',
            cookie: 'token=xyz',
          },
        },
        userId: 7,
      },
      'redaction check',
    );

    const rawLine = capturedChunks.join('');
    expect(rawLine).not.toContain('super-secret-password');
    expect(rawLine).not.toContain('jwt-secret-token');
    expect(rawLine).not.toContain('Bearer top-secret');
    expect(rawLine).not.toContain('token=xyz');

    const parsedLine = JSON.parse(rawLine);
    expect(parsedLine.level).toBe('info');
    expect(parsedLine.password).toBe('[REDACTED]');
    expect(parsedLine.token).toBe('[REDACTED]');
    expect(parsedLine.cookie).toBe('[REDACTED]');
    expect(parsedLine.req.headers.authorization).toBe('[REDACTED]');
    expect(parsedLine.req.headers.cookie).toBe('[REDACTED]');
    expect(parsedLine.userId).toBe(7);
  });

  it('resolves route pattern instead of raw URL and collapses 404 paths', () => {
    const matchedRequest = {
      baseUrl: '/api/products',
      route: { path: '/:id' },
      path: '/42',
    } as Request;
    expect(resolveRoutePattern(matchedRequest, 200)).toBe('/api/products/:id');

    const unmatchedRequest = {
      baseUrl: '',
      path: '/random-bot-scan-path',
    } as Request;
    expect(resolveRoutePattern(unmatchedRequest, 404)).toBe('unmatched');
  });

  it('logs slow queries by name and duration without exposing SQL parameters', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    mockQuery.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return { rowCount: 1, rows: [{ id: 1 }] };
    });

    await executeQuery('auth.find_user_by_email', 'SELECT * FROM users WHERE email = $1', [
      'private-user@example.com',
    ]);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const [loggedContext, loggedMessage] = warnSpy.mock.calls[0];
    expect(loggedMessage).toBe('Slow database query detected');
    expect(loggedContext).toMatchObject({
      queryName: 'auth.find_user_by_email',
      rowCount: 1,
    });
    expect(JSON.stringify(loggedContext)).not.toContain('private-user@example.com');

    warnSpy.mockRestore();
  });
});
