import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { logAuditEvent } from '../config/logger.js';
import { AuthUser } from '../types/models.js';

function isValidAuthPayload(payload: unknown): payload is AuthUser {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }

  const candidate = payload as Partial<AuthUser>;
  const hasValidId = typeof candidate.id === 'number';
  const hasValidEmail = typeof candidate.email === 'string';
  const hasValidRole = candidate.role === 'user' || candidate.role === 'admin';

  return hasValidId && hasValidEmail && hasValidRole;
}

export function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const token = request.cookies?.[config.auth.cookieName];

  if (!token) {
    response.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const decodedToken = jwt.verify(token, config.auth.jwtSecret);
    if (!isValidAuthPayload(decodedToken)) {
      response.status(401).json({ error: 'Invalid or expired token' });
      return;
    }

    request.user = {
      id: decodedToken.id,
      email: decodedToken.email,
      role: decodedToken.role,
    };
    next();
  } catch {
    response.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  if (!request.user) {
    response.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (request.user.role !== 'admin') {
    logAuditEvent('warn', 'auth.forbidden', {
      reqId: request.id ? String(request.id) : undefined,
      userId: request.user.id,
      method: request.method,
      path: request.baseUrl + request.path,
    });
    response.status(403).json({ error: 'Admin access required' });
    return;
  }

  next();
}
