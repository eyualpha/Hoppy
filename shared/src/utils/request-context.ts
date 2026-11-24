import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

import { trace, context } from '@opentelemetry/api';
import { NextFunction, Request, Response } from 'express';

const uuidv4 = randomUUID;

export interface RequestContextData {
  requestId: string;
  correlationId: string;
  traceId?: string;
  spanId?: string;
  traceparent?: string;
  userId?: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestContextData>();

export function getRequestContext(): RequestContextData | undefined {
  return requestContextStorage.getStore();
}

export function runWithRequestContext<T>(data: RequestContextData, fn: () => T): T {
  return requestContextStorage.run(data, fn);
}

/**
 * Express middleware for request correlation and distributed trace context:
 * 1. Preserves or generates X-Correlation-ID and X-Request-ID.
 * 2. Preserves or synthesizes W3C traceparent (00-traceId-spanId-flags).
 * 3. Echoes correlation headers onto the HTTP response.
 * 4. Stores context in AsyncLocalStorage so loggers and clients access it without argument drilling.
 */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const correlationId =
    (req.headers['x-correlation-id'] as string) ||
    (req.headers['x-request-id'] as string) ||
    uuidv4();

  const requestId = (req.headers['x-request-id'] as string) || correlationId;

  // W3C traceparent (format: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01)
  let traceparent = req.headers['traceparent'] as string | undefined;
  let traceId: string | undefined;
  let spanId: string | undefined;

  // First check if OpenTelemetry already created an active span
  const activeSpan = trace.getSpan(context.active());
  if (activeSpan) {
    const spanCtx = activeSpan.spanContext();
    if (spanCtx.traceId && spanCtx.spanId) {
      traceId = spanCtx.traceId;
      spanId = spanCtx.spanId;
      traceparent = `00-${traceId}-${spanId}-01`;
    }
  }

  // If still no traceparent, parse existing header or generate a compliant one
  if (traceparent && traceparent.startsWith('00-') && traceparent.split('-').length >= 4) {
    const parts = traceparent.split('-');
    traceId = parts[1];
    spanId = parts[2];
  } else if (!traceparent) {
    // Generate valid 32-hex traceId and 16-hex spanId
    traceId = correlationId.replace(/-/g, '').padEnd(32, '0').slice(0, 32);
    spanId = uuidv4().replace(/-/g, '').slice(0, 16);
    traceparent = `00-${traceId}-${spanId}-01`;
  }

  // Set normalized headers on request
  req.headers['x-correlation-id'] = correlationId;
  req.headers['x-request-id'] = requestId;
  req.headers['traceparent'] = traceparent;

  // Echo to response headers
  res.setHeader('X-Correlation-ID', correlationId);
  res.setHeader('X-Request-ID', requestId);

  const contextData: RequestContextData = {
    correlationId,
    requestId,
    traceId,
    spanId,
    traceparent,
    userId: req.headers['x-user-id'] as string | undefined,
  };

  requestContextStorage.run(contextData, () => {
    next();
  });
}
