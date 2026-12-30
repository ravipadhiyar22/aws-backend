import 'dotenv/config';
import { z } from 'zod';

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
  SLOW_QUERY_THRESHOLD_MS: z.coerce.number().int().positive().default(500),
  RATE_LIMIT_ENABLED: booleanFromEnvSchema,
  RATE_LIMIT_MULTIPLIER: z.coerce.number().positive().default(1),
});

const parsedEnvironment = environmentSchema.safeParse(process.env);

if (!parsedEnvironment.success) {
  console.error(
    'Invalid environment variables:',
    parsedEnvironment.error.flatten().fieldErrors,
  );
  process.exit(1);
}

const env = parsedEnvironment.data;

let defaultLogLevel: z.infer<typeof logLevelSchema>;
if (env.NODE_ENV === 'test') {
  defaultLogLevel = 'silent';
} else if (env.NODE_ENV === 'development') {
  defaultLogLevel = 'debug';
} else {
  defaultLogLevel = 'info';
}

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
    multiplier: env.RATE_LIMIT_MULTIPLIER,
  },
} as const;
