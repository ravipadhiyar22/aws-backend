import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/testdb';
  process.env.JWT_SECRET = 'test-secret-key-at-least-16-chars';
});

import { buildLoggerOptions } from '../src/config/logger.js';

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
