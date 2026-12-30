import crypto from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Request, Response } from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from '../config/logger.js';

const MAX_REQUEST_ID_LENGTH = 128;

export function resolveRequestId(
  incomingRequest: IncomingMessage,
  serverResponse: ServerResponse,
): string {
  const headerValue = incomingRequest.headers['x-request-id'];
  const rawHeader = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const trimmedId = typeof rawHeader === 'string' ? rawHeader.trim() : '';

  // Reuse Nginx's X-Request-Id when valid so Nginx and Node logs share one ID.
  const requestId =
    trimmedId.length > 0 && trimmedId.length <= MAX_REQUEST_ID_LENGTH
      ? trimmedId
      : crypto.randomUUID();

  serverResponse.setHeader('X-Request-Id', requestId);
  return requestId;
}

export function resolveRoutePattern(
  request: Request,
  statusCode: number,
): string {
  if (request.route?.path) {
    return `${request.baseUrl}${request.route.path}`;
  }

  // Group unmatched 404 paths together so random bot scans don't flood unique route names.
  if (statusCode === 404) {
    return 'unmatched';
  }

  return request.baseUrl || request.path;
}

function buildRequestLogFields(
  incomingRequest: IncomingMessage,
  serverResponse: ServerResponse,
  loggableObject: Record<string, unknown>,
): Record<string, unknown> {
  const request = incomingRequest as Request;
  const response = serverResponse as Response;

  return {
    ...loggableObject,
    reqId: request.id ? String(request.id) : undefined,
    method: request.method,
    route: resolveRoutePattern(request, response.statusCode),
    status: response.statusCode,
    durationMs: Math.round(Number(loggableObject.responseTime) || 0),
    ip: request.ip,
    ...(request.user ? { userId: request.user.id } : {}),
  };
}

export const requestLogger = pinoHttp<IncomingMessage, ServerResponse>({
  logger,
  genReqId: resolveRequestId,
  customProps: function emptyCustomProps() {
    return {};
  },
  // Strip raw req/res objects so headers, cookies, and query strings are never logged.
  serializers: {
    req: function omitReq() {
      return undefined;
    },
    res: function omitRes() {
      return undefined;
    },
  },
  autoLogging: {
    ignore: function ignoreHealthCheck(incomingRequest: IncomingMessage) {
      const urlPath = incomingRequest.url?.split('?')[0];
      return urlPath === '/health';
    },
  },
  customLogLevel: function pickLogLevel(
    _incomingRequest: IncomingMessage,
    serverResponse: ServerResponse,
    error?: Error,
  ) {
    if (error || serverResponse.statusCode >= 500) {
      return 'error';
    }
    if (serverResponse.statusCode >= 400) {
      return 'warn';
    }
    return 'info';
  },
  customSuccessMessage: function successMessage() {
    return 'request.completed';
  },
  customErrorMessage: function errorMessage() {
    return 'request.errored';
  },
  customSuccessObject: buildRequestLogFields,
  customErrorObject: function buildErrorFields(
    incomingRequest: IncomingMessage,
    serverResponse: ServerResponse,
    _error: Error,
    loggableObject: Record<string, unknown>,
  ) {
    return buildRequestLogFields(
      incomingRequest,
      serverResponse,
      loggableObject,
    );
  },
  customAttributeKeys: {
    responseTime: 'durationMs',
  },
});
