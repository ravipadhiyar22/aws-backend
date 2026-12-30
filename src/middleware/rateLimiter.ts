import { Request, Response } from 'express';
import {
  ipKeyGenerator,
  rateLimit,
  RateLimitRequestHandler,
  Store,
} from 'express-rate-limit';
import { config } from '../config/env.js';

interface LimiterOptions {
  identifier: string;
  windowMs: number;
  max: number;
  message: string;
  keyBy?: 'ip' | 'ipAndEmail' | 'userOrIp';
  skipSuccess?: boolean;
  // Optional store so we can pass a Redis store later when running 2+ servers.
  store?: Store;
}

// Reusable tiers so adding 500 routes never requires adding 500 env variables.
const RATE_LIMIT_TIERS = {
  global: { windowMs: 60_000, max: 100 },
  login: { windowMs: 15 * 60_000, max: 10 },
  register: { windowMs: 60 * 60_000, max: 5 },
  upload: { windowMs: 60 * 60_000, max: 20 },
  write: { windowMs: 60_000, max: 60 },
  publicRead: { windowMs: 60_000, max: 100 },
} as const;

function scaledLimit(baseMax: number): number {
  return Math.max(1, Math.round(baseMax * config.rateLimit.multiplier));
}

export function createRateLimiter(
  options: LimiterOptions,
): RateLimitRequestHandler {
  const keyBy = options.keyBy ?? 'ip';

  return rateLimit({
    identifier: options.identifier,
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: options.skipSuccess ?? false,
    store: options.store,

    keyGenerator: function generateKey(request: Request): string {
      if (keyBy === 'userOrIp' && request.user) {
        return `user:${request.user.id}`;
      }

      // Group IPv6 addresses by /64 so one user can't bypass limits by rotating suffixes.
      const rawIp = request.ip || request.socket.remoteAddress || 'unknown';
      const clientIp = ipKeyGenerator(rawIp, 64);

      if (keyBy === 'ipAndEmail') {
        let email = '';
        if (typeof request.body?.email === 'string') {
          email = request.body.email.toLowerCase().trim();
        }

        return email ? `ip:${clientIp}:email:${email}` : `ip:${clientIp}`;
      }

      return `ip:${clientIp}`;
    },

    skip: function shouldSkip(request: Request): boolean {
      if (!config.rateLimit.enabled) {
        return true;
      }

      // Never block CORS preflight or load balancer /health checks.
      if (request.method === 'OPTIONS' || request.path === '/health') {
        return true;
      } else {
        return false;
      }
    },

    handler: function handleLimitReached(
      request: Request,
      response: Response,
    ): void {
      const retryHeader = Number(response.getHeader('Retry-After'));
      const retryAfterSeconds =
        Number.isFinite(retryHeader) && retryHeader > 0
          ? Math.ceil(retryHeader)
          : Math.ceil(options.windowMs / 1000);

      console.warn('rate_limit.exceeded', {
        limiter: options.identifier,
        method: request.method,
        route: request.originalUrl,
        ip: request.ip,
        userId: request.user?.id,
        retryAfterSeconds,
      });

      response.status(429).json({
        error: options.message,
        retryAfterSeconds,
      });
    },
  });
}

// Baseline limit for all /api routes.
export const globalApiRateLimiter = createRateLimiter({
  identifier: 'global-api',
  windowMs: RATE_LIMIT_TIERS.global.windowMs,
  max: scaledLimit(RATE_LIMIT_TIERS.global.max),
  message: 'Too many requests. Please try again later.',
});

// Login uses IP + email and only counts failed attempts, so shared IPs don't lock out valid users.
export const loginRateLimiter = createRateLimiter({
  identifier: 'auth-login',
  windowMs: RATE_LIMIT_TIERS.login.windowMs,
  max: scaledLimit(RATE_LIMIT_TIERS.login.max),
  keyBy: 'ipAndEmail',
  skipSuccess: true,
  message: 'Too many failed login attempts. Please wait and try again.',
});

export const registerRateLimiter = createRateLimiter({
  identifier: 'auth-register',
  windowMs: RATE_LIMIT_TIERS.register.windowMs,
  max: scaledLimit(RATE_LIMIT_TIERS.register.max),
  message: 'Too many registration attempts. Please try again later.',
});

// Admin routes below must be mounted AFTER requireAuth so request.user is available.
export const uploadPresignRateLimiter = createRateLimiter({
  identifier: 'upload-presign',
  windowMs: RATE_LIMIT_TIERS.upload.windowMs,
  max: scaledLimit(RATE_LIMIT_TIERS.upload.max),
  keyBy: 'userOrIp',
  message: 'Too many image upload requests. Please slow down and try again.',
});

export const productWriteRateLimiter = createRateLimiter({
  identifier: 'product-write',
  windowMs: RATE_LIMIT_TIERS.write.windowMs,
  max: scaledLimit(RATE_LIMIT_TIERS.write.max),
  keyBy: 'userOrIp',
  message: 'Too many product changes. Please slow down and try again.',
});

export const publicReadRateLimiter = createRateLimiter({
  identifier: 'public-read',
  windowMs: RATE_LIMIT_TIERS.publicRead.windowMs,
  max: scaledLimit(RATE_LIMIT_TIERS.publicRead.max),
  message: 'Too many requests. Please try again later.',
});
