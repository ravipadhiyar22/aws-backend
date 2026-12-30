import pino, { LoggerOptions } from 'pino';
import { config } from './env.js';

const REDACTED_PATHS = [
  'password',
  'passwordHash',
  'password_hash',
  'token',
  'jwt',
  'secret',
  'authorization',
  'cookie',
  'cookies',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.authorization',
  '*.cookie',
  'req.headers.authorization',
  'req.headers.cookie',
];

export function buildLoggerOptions(
  levelOverride?: LoggerOptions['level'],
): LoggerOptions {
  const options: LoggerOptions = {
    level: levelOverride ?? config.logging.level,
    timestamp: pino.stdTimeFunctions.isoTime,
    // Replace any accidental secret fields with "[Redacted]" before writing logs.
    redact: {
      paths: REDACTED_PATHS,
      censor: '[Redacted]',
    },
  };

  if (config.isDevelopment) {
    // Readable colored output in local dev; production stays raw JSON for tail/jq/Grafana.
    options.transport = {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    };
  } else {
    // Pino does not allow formatters.level when a worker transport is active.
    options.formatters = {
      level: function formatLevel(label: string) {
        return { level: label };
      },
    };
  }

  return options;
}

export const logger = pino(buildLoggerOptions());
