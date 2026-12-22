import crypto from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Request, Response } from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from '../config/logger.js';

const REQUEST_ID_HEADER = 'x-request-id';
const MAX_REQUEST_ID_LENGTH = 128;

export function resolveRequestId(
  incomingRequest: IncomingMessage,
  serverResponse: ServerResponse,
): string {
  const headerValue = incomingRequest.headers[REQUEST_ID_HEADER];
  const providedId = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const trimmedId = typeof providedId === 'string' ? providedId.trim() : '';

  // Reuse Nginx's X-Request-Id when valid so proxy and app logs correlate; otherwise generate one.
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

  // Group unmatched 404 paths together so bot scans do not explode log/metric cardinality.
  if (statusCode === 404) {
    return 'unmatched';
  }

  return request.baseUrl || request.path;
}

export const requestLogger = pinoHttp<IncomingMessage, ServerResponse>({
  logger,
  genReqId: resolveRequestId,
  customProps: () => ({}),
  // Avoid pino-http dumping full raw req/res objects (headers, cookies, user-agent bloat).
  serializers: {
    req: () => undefined,
    res: () => undefined,
  },
  autoLogging: {
    ignore: (incomingRequest) => {
      const urlPath = incomingRequest.url?.split('?')[0];
      return urlPath === '/health';
    },
  },
  customLogLevel: (_incomingRequest, serverResponse, error) => {
    if (error || serverResponse.statusCode >= 500) {
      return 'error';
    }
    if (serverResponse.statusCode >= 400) {
      return 'warn';
    }
    return 'info';
  },
  customSuccessMessage: () => 'request completed',
  customErrorMessage: () => 'request errored',
  customSuccessObject: (incomingRequest, serverResponse, loggableObject) => {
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
  },
  customErrorObject: (
    incomingRequest,
    serverResponse,
    _error,
    loggableObject,
  ) => {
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
  },
  customAttributeKeys: {
    responseTime: 'durationMs',
  },
});
