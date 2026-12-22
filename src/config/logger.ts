import pino, { LoggerOptions } from 'pino';
import { config } from './env.js';

export const REDACTED_LOG_PATHS = [
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'password_hash',
  '*.password_hash',
  'token',
  '*.token',
  'cookie',
  '*.cookie',
  'authorization',
  '*.authorization',
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'headers.authorization',
  'headers.cookie',
  'body.password',
  'body.token',
];

export function buildLoggerOptions(options?: {
  level?: string;
  usePrettyPrint?: boolean;
}): LoggerOptions {
  const level = options?.level ?? config.logging.level;
  const usePrettyPrint = options?.usePrettyPrint ?? config.isDevelopment;

  return {
    level,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: REDACTED_LOG_PATHS,
      censor: '[REDACTED]',
    },
    // Pino forbids formatters.level when using a worker transport like pino-pretty.
    ...(usePrettyPrint
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          },
        }
      : {
          formatters: {
            level: (label) => ({ level: label }),
          },
        }),
  };
}

export const logger = pino(buildLoggerOptions());

export function logAuditEvent(
  level: 'info' | 'warn',
  event: string,
  details: Record<string, unknown>,
): void {
  logger[level]({ audit: true, event, ...details }, event);
}
