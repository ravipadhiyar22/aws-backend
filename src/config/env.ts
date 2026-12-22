import 'dotenv/config';
import { z } from 'zod';

const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_SLOW_QUERY_THRESHOLD_MS = 500;

// Avoid z.coerce.boolean(), which incorrectly parses the string "false" as true.
const booleanFromEnvSchema = z
  .enum(['true', 'false'])
  .default('true')
  .transform((value) => value === 'true');

const logLevelSchema = z.enum([
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
]);

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default('7d'),
  COOKIE_NAME: z.string().default('token'),
  AWS_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default(''),
  CLOUDFRONT_URL: z.string().default(''),
  LOG_LEVEL: logLevelSchema.optional(),
  SLOW_QUERY_THRESHOLD_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_SLOW_QUERY_THRESHOLD_MS),
  RATE_LIMIT_ENABLED: booleanFromEnvSchema,
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_RATE_LIMIT_WINDOW_MS),
  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_REGISTER_MAX: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_UPLOAD_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_PRODUCT_WRITE_MAX: z.coerce.number().int().positive().default(60),
});

const parsedEnvironment = environmentSchema.safeParse(process.env);

if (!parsedEnvironment.success) {
  // Logger depends on validated config, so emit structured JSON directly to stderr on boot failure.
  process.stderr.write(
    `${JSON.stringify({
      level: 'fatal',
      time: new Date().toISOString(),
      msg: 'Invalid environment variables',
      errors: parsedEnvironment.error.flatten().fieldErrors,
    })}\n`,
  );
  process.exit(1);
}

const env = parsedEnvironment.data;

const defaultLogLevel =
  env.NODE_ENV === 'test'
    ? 'silent'
    : env.NODE_ENV === 'development'
      ? 'debug'
      : 'info';

const allowedCorsOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

export const config = {
  nodeEnv: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  isDevelopment: env.NODE_ENV === 'development',
  port: env.PORT,
  allowedCorsOrigins,
  database: {
    url: env.DATABASE_URL,
    isRds: env.DATABASE_URL.includes('rds.amazonaws.com'),
    maxConnections: 10,
    slowQueryThresholdMs: env.SLOW_QUERY_THRESHOLD_MS,
  },
  auth: {
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN,
    cookieName: env.COOKIE_NAME,
    cookieMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
    bcryptSaltRounds: 10,
  },
  aws: {
    region: env.AWS_REGION,
    s3Bucket: env.S3_BUCKET,
    cloudFrontUrl: env.CLOUDFRONT_URL,
  },
  logging: {
    level: env.LOG_LEVEL ?? defaultLogLevel,
  },
  rateLimit: {
    enabled: env.RATE_LIMIT_ENABLED,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    globalMax: env.RATE_LIMIT_GLOBAL_MAX,
    loginMax: env.RATE_LIMIT_LOGIN_MAX,
    registerMax: env.RATE_LIMIT_REGISTER_MAX,
    uploadMax: env.RATE_LIMIT_UPLOAD_MAX,
    productWriteMax: env.RATE_LIMIT_PRODUCT_WRITE_MAX,
  },
} as const;
