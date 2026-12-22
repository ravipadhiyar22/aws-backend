import { NextFunction, Request, Response } from 'express';
import { logger } from '../config/logger.js';
import { resolveRoutePattern } from './requestLogger.js';

export function notFoundHandler(_request: Request, response: Response): void {
  response.status(404).json({ error: 'Route not found' });
}

// Express identifies error-handling middleware strictly by having all four parameters.
export function globalErrorHandler(
  error: Error,
  request: Request,
  response: Response,
  _next: NextFunction,
): void {
  const requestId = request.id ? String(request.id) : undefined;

  // Log the error once centrally with stack trace and context; never leak stack traces to clients.
  logger.error(
    {
      err: error,
      reqId: requestId,
      method: request.method,
      route: resolveRoutePattern(request, 500),
      ...(request.user ? { userId: request.user.id } : {}),
    },
    'Unhandled request error',
  );

  response.status(500).json({
    error: 'Internal server error',
    ...(requestId ? { requestId } : {}),
  });
}
