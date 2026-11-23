import { context, trace } from '@opentelemetry/api';
import winston from 'winston';

import { getRequestContext } from './request-context';

export interface StructuredLoggerOptions {
  serviceName: string;
  level?: string;
  additionalTransports?: winston.transport[];
}

/**
 * Winston format that automatically attaches OpenTelemetry traceId/spanId
 * and AsyncLocalStorage requestId/correlationId to every JSON log entry.
 */
export const correlatedTraceFormat = winston.format((info) => {
  // 1. OpenTelemetry active span correlation
  const activeSpan = trace.getSpan(context.active());
  if (activeSpan) {
    const spanContext = activeSpan.spanContext();
    if (spanContext.traceId) {
      info.traceId = spanContext.traceId;
    }
    if (spanContext.spanId) {
      info.spanId = spanContext.spanId;
    }
  }

  // 2. Request context correlation (AsyncLocalStorage)
  const reqCtx = getRequestContext();
  if (reqCtx) {
    if (!info.requestId && reqCtx.requestId) {
      info.requestId = reqCtx.requestId;
    }
    if (!info.correlationId && reqCtx.correlationId) {
      info.correlationId = reqCtx.correlationId;
    }
    if (!info.traceId && reqCtx.traceId) {
      info.traceId = reqCtx.traceId;
    }
    if (!info.spanId && reqCtx.spanId) {
      info.spanId = reqCtx.spanId;
    }
  }

  return info;
});

/**
 * Factory function creating a standardized structured logger for Hoppy services.
 */
export function createStructuredLogger(
  serviceNameOrOptions: string | StructuredLoggerOptions,
): winston.Logger {
  const options: StructuredLoggerOptions =
    typeof serviceNameOrOptions === 'string'
      ? { serviceName: serviceNameOrOptions }
      : serviceNameOrOptions;

  const defaultLevel =
    process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'error' : 'info');

  const transports: winston.transport[] = options.additionalTransports
    ? [new winston.transports.Console(), ...options.additionalTransports]
    : [new winston.transports.Console()];

  return winston.createLogger({
    level: options.level || defaultLevel,
    format: winston.format.combine(
      winston.format.timestamp(),
      correlatedTraceFormat(),
      winston.format.json(),
    ),
    defaultMeta: { service: options.serviceName },
    transports,
  });
}
