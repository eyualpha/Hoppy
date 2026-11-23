import { RequestContextData, requestContextStorage } from '@hoppy/shared';
import { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

/**
 * Request identity and correlation middleware:
 * 1. Checks for existing `x-correlation-id` or `x-request-id`; if missing, generates UUIDv4.
 * 2. Propagates both headers downstream and echoes them on client response headers.
 * 3. Sanitizes untrusted identity headers (`x-user-id`) from external incoming requests
 *    to prevent identity spoofing attacks.
 * 4. Preserves or synthesizes W3C `traceparent` for distributed tracing observability.
 * 5. Runs the request inside AsyncLocalStorage requestContextStorage.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Extract or generate correlation ID
  const correlationId =
    (req.headers['x-correlation-id'] as string) ||
    (req.headers['x-request-id'] as string) ||
    uuidv4();

  // Normalize and assign to request headers
  req.headers['x-correlation-id'] = correlationId;
  req.headers['x-request-id'] = correlationId;

  // Echo to response headers for client-side and ingress tracing
  res.setHeader('X-Correlation-ID', correlationId);
  res.setHeader('X-Request-ID', correlationId);

  // SANITIZE: Delete untrusted incoming identity headers.
  // Downstream services must only trust x-user-id if validated and set by gatewayAuthMiddleware.
  delete req.headers['x-user-id'];

  // W3C traceparent propagation
  let traceparent = req.headers['traceparent'] as string | undefined;
  let traceId: string;
  let spanId: string;

  if (traceparent && traceparent.startsWith('00-') && traceparent.split('-').length >= 4) {
    const parts = traceparent.split('-');
    traceId = parts[1];
    spanId = parts[2];
  } else {
    // Generate standard W3C traceparent if not present
    traceId = correlationId.replace(/-/g, '').padEnd(32, '0').slice(0, 32);
    spanId = uuidv4().replace(/-/g, '').slice(0, 16);
    traceparent = `00-${traceId}-${spanId}-01`;
    req.headers['traceparent'] = traceparent;
  }

  const contextData: RequestContextData = {
    correlationId,
    requestId: correlationId,
    traceId,
    spanId,
    traceparent,
  };

  requestContextStorage.run(contextData, () => {
    next();
  });
}
