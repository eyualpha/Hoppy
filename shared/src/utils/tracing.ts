import { context, Context, propagation, Span, SpanStatusCode, trace } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';

try {
  const contextManager = new AsyncLocalStorageContextManager();
  contextManager.enable();
  context.setGlobalContextManager(contextManager);
} catch {
  // Ignore if already registered
}

try {
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
} catch {
  // Ignore if already registered
}

export interface TracingOptions {
  serviceName: string;
  endpoint?: string;
  enabled?: boolean;
}

let activeSdk: NodeSDK | null = null;

/**
 * Initializes OpenTelemetry NodeSDK before instrumented modules load.
 * Exports trace spans to Jaeger via OTLP HTTP receiver (port 4318).
 */
export function initTracing(options: TracingOptions): NodeSDK | null {
  const isTest = process.env.NODE_ENV === 'test';
  const explicitlyEnabled = process.env.OTEL_ENABLED === 'true';
  const shouldEnable = options.enabled ?? (explicitlyEnabled || !isTest);

  if (!shouldEnable) {
    return null;
  }

  if (activeSdk) {
    return activeSdk;
  }

  let endpoint =
    options.endpoint ||
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
    'http://jaeger:4318/v1/traces';

  if (!endpoint.endsWith('/v1/traces')) {
    endpoint = `${endpoint.replace(/\/+$/, '')}/v1/traces`;
  }

  const traceExporter = new OTLPTraceExporter({
    url: endpoint,
  });

  activeSdk = new NodeSDK({
    serviceName: options.serviceName,
    traceExporter,
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': { enabled: false },
        '@opentelemetry/instrumentation-dns': { enabled: false },
      }),
    ],
  });

  try {
    activeSdk.start();
  } catch (err) {
    // If tracing cannot start (e.g., offline dev), do not crash application
    activeSdk = null;
  }

  return activeSdk;
}

/**
 * Gracefully flushes pending spans and terminates the OpenTelemetry SDK.
 */
export async function shutdownTracing(): Promise<void> {
  if (activeSdk) {
    try {
      await activeSdk.shutdown();
    } catch {
      // Ignore shutdown errors
    } finally {
      activeSdk = null;
    }
  }
}

/**
 * Safely extracts active traceId, spanId, and W3C traceparent from the active OpenTelemetry context.
 */
export function getActiveTraceContext(): {
  traceId?: string;
  spanId?: string;
  traceparent?: string;
} {
  const activeSpan = trace.getSpan(context.active());
  if (activeSpan) {
    const spanCtx = activeSpan.spanContext();
    if (spanCtx.traceId && spanCtx.spanId) {
      return {
        traceId: spanCtx.traceId,
        spanId: spanCtx.spanId,
        traceparent: `00-${spanCtx.traceId}-${spanCtx.spanId}-${spanCtx.traceFlags.toString(16).padStart(2, '0')}`,
      };
    }
  }
  return {};
}

/**
 * Helper to extract OpenTelemetry context from carrier headers (e.g. HTTP or AMQP).
 */
export function extractCarrierContext(carrier: Record<string, unknown>): Context {
  return propagation.extract(context.active(), carrier as Record<string, string>);
}

/**
 * Helper to inject active context into carrier headers (e.g. HTTP or AMQP).
 */
export function injectCarrierContext(
  carrier: Record<string, unknown> = {},
  ctx?: Context,
): Record<string, unknown> {
  propagation.inject(ctx || context.active(), carrier as Record<string, string>);
  return carrier;
}

/**
 * Helper to run an async operation within an explicitly named trace span.
 */
export async function runInSpan<T>(
  tracerName: string,
  spanName: string,
  operation: (span: Span) => Promise<T>,
  parentContext?: Context,
): Promise<T> {
  const tracer = trace.getTracer(tracerName);
  const activeCtx = parentContext ?? context.active();
  return tracer.startActiveSpan(spanName, {}, activeCtx, async (span: Span) => {
    try {
      const result = await operation(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : String(error),
      });
      span.recordException(error as Error);
      throw error;
    } finally {
      span.end();
    }
  });
}
