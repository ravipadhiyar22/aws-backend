import { NextFunction, Request, Response, Router } from 'express';
import { config } from '../config/env.js';
import { logAuditEvent } from '../config/logger.js';
import { requireAuth } from '../middleware/auth.js';
import {
  loginRateLimiter,
  registerRateLimiter,
} from '../middleware/rateLimiter.js';
import {
  authenticateUser,
  buildAuthCookieOptions,
  buildBaseCookieOptions,
  isDuplicateEmailError,
  registerUser,
  signAuthToken,
} from '../services/authService.js';
import { credentialsSchema } from '../validators/authValidators.js';

export const authRouter = Router();

authRouter.post(
  '/register',
  registerRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    const reqId = request.id ? String(request.id) : undefined;

    try {
      const parsedBody = credentialsSchema.safeParse(request.body);
      if (!parsedBody.success) {
        logAuditEvent('warn', 'auth.register.failed', {
          reqId,
          reason: 'invalid_input',
        });
        response
          .status(400)
          .json({ error: 'Valid email and password (min 6 chars) required' });
        return;
      }

      const user = await registerUser(
        parsedBody.data.email,
        parsedBody.data.password,
      );
      const token = signAuthToken(user);

      logAuditEvent('info', 'auth.register.success', {
        reqId,
        userId: user.id,
      });

      response.cookie(config.auth.cookieName, token, buildAuthCookieOptions());
      response.status(201).json({ user });
    } catch (error) {
      if (isDuplicateEmailError(error)) {
        logAuditEvent('warn', 'auth.register.failed', {
          reqId,
          reason: 'duplicate_email',
        });
        response.status(409).json({ error: 'Email already registered' });
        return;
      }
      next(error);
    }
  },
);

authRouter.post(
  '/login',
  loginRateLimiter,
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    const reqId = request.id ? String(request.id) : undefined;

    try {
      const parsedBody = credentialsSchema.safeParse(request.body);
      if (!parsedBody.success) {
        logAuditEvent('warn', 'auth.login.failed', {
          reqId,
          reason: 'invalid_input',
        });
        response
          .status(400)
          .json({ error: 'Valid email and password required' });
        return;
      }

      const user = await authenticateUser(
        parsedBody.data.email,
        parsedBody.data.password,
      );
      if (!user) {
        logAuditEvent('warn', 'auth.login.failed', {
          reqId,
          reason: 'invalid_credentials',
          ip: request.ip,
        });
        response.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const token = signAuthToken(user);

      logAuditEvent('info', 'auth.login.success', {
        reqId,
        userId: user.id,
      });

      response.cookie(config.auth.cookieName, token, buildAuthCookieOptions());
      response.json({ user });
    } catch (error) {
      next(error);
    }
  },
);

authRouter.post('/logout', (request: Request, response: Response): void => {
  logAuditEvent('info', 'auth.logout', {
    reqId: request.id ? String(request.id) : undefined,
    ...(request.user ? { userId: request.user.id } : {}),
  });
  response.clearCookie(config.auth.cookieName, buildBaseCookieOptions());
  response.json({ message: 'Logged out' });
});

authRouter.get(
  '/me',
  requireAuth,
  (request: Request, response: Response): void => {
    response.json({ user: request.user });
  },
);
