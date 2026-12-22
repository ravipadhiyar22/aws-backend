import { Request, Response } from 'express';
import {
  ipKeyGenerator,
  rateLimit,
  RateLimitRequestHandler,
  Store,
} from 'express-rate-limit';
import { config } from '../config/env.js';
import { logAuditEvent } from '../config/logger.js';

export interface RateLimiterPolicyOptions {
  identifier: string;
  windowMs: number;
  maxRequests: number;
  message: string;
  enabled?: boolean;
  keyStrategy?: 'ip' | 'userOrIp';
  skipSuccessfulRequests?: boolean;
  // Defaults to in-memory storage (single instance). Pass a Redis store here when scaling horizontally.
  store?: Store;
}

function resolveClientIpKey(request: Request): string {
  const clientIp = request.ip ?? request.socket.remoteAddress ?? 'unknown';
  return ipKeyGenerator(clientIp);
}

function resolveRateLimitKey(
  request: Request,
  keyStrategy: 'ip' | 'userOrIp',
): string {
  if (keyStrategy === 'userOrIp' && request.user) {
    return `user:${request.user.id}`;
  }

  return `ip:${resolveClientIpKey(request)}`;
}

function resolveRetryAfterSeconds(
  response: Response,
  fallbackWindowMs: number,
): number {
  const retryAfterHeader = response.getHeader('Retry-After');
  const parsedSeconds = Number(retryAfterHeader);

  if (Number.isFinite(parsedSeconds) && parsedSeconds > 0) {
    return Math.ceil(parsedSeconds);
  }

  return Math.ceil(fallbackWindowMs / 1000);
}

function shouldSkipRequest(request: Request, isEnabled: boolean): boolean {
  if (!isEnabled) {
    return true;
  }

  // Never throttle CORS preflight checks or infrastructure health probes.
  if (request.method === 'OPTIONS') {
    return true;
  }

  if (request.path === '/health') {
    return true;
  }

  return false;
}

export function createRateLimiter(
  options: RateLimiterPolicyOptions,
): RateLimitRequestHandler {
  const isEnabled = options.enabled ?? config.rateLimit.enabled;
  const keyStrategy = options.keyStrategy ?? 'ip';

  return rateLimit({
    identifier: options.identifier,
    windowMs: options.windowMs,
    limit: options.maxRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    store: options.store,
    keyGenerator: (request) => resolveRateLimitKey(request, keyStrategy),
    skip: (request) => shouldSkipRequest(request, isEnabled),
    handler: (request: Request, response: Response) => {
      const retryAfterSeconds = resolveRetryAfterSeconds(
        response,
        options.windowMs,
      );

      logAuditEvent('warn', 'rate_limit.exceeded', {
        reqId: request.id ? String(request.id) : undefined,
        limiter: options.identifier,
        method: request.method,
        route: request.route?.path
          ? `${request.baseUrl}${request.route.path}`
          : request.baseUrl || request.path,
        ip: request.ip,
        ...(request.user ? { userId: request.user.id } : {}),
        retryAfterSeconds,
      });

      response.status(429).json({
        error: options.message,
        retryAfterSeconds,
      });
    },
  });
}

// Baseline cap across all /api routes.
export const globalApiRateLimiter = createRateLimiter({
  identifier: 'global-api',
  windowMs: config.rateLimit.windowMs,
  maxRequests: config.rateLimit.globalMax,
  message: 'Too many requests. Please try again later.',
});

// Counts only failed login attempts so users behind a shared office/NAT IP are not locked out by valid logins.
export const loginRateLimiter = createRateLimiter({
  identifier: 'auth-login',
  windowMs: config.rateLimit.windowMs,
  maxRequests: config.rateLimit.loginMax,
  skipSuccessfulRequests: true,
  message: 'Too many failed login attempts. Please wait and try again.',
});

export const registerRateLimiter = createRateLimiter({
  identifier: 'auth-register',
  windowMs: config.rateLimit.windowMs,
  maxRequests: config.rateLimit.registerMax,
  message: 'Too many registration attempts. Please try again later.',
});

// Keyed by authenticated admin user ID (must be mounted after requireAuth).
export const uploadPresignRateLimiter = createRateLimiter({
  identifier: 'upload-presign',
  windowMs: config.rateLimit.windowMs,
  maxRequests: config.rateLimit.uploadMax,
  keyStrategy: 'userOrIp',
  message: 'Too many image upload requests. Please slow down and try again.',
});

// Keyed by authenticated admin user ID (must be mounted after requireAuth).
export const productWriteRateLimiter = createRateLimiter({
  identifier: 'product-write',
  windowMs: config.rateLimit.windowMs,
  maxRequests: config.rateLimit.productWriteMax,
  keyStrategy: 'userOrIp',
  message: 'Too many product changes. Please slow down and try again.',
});
