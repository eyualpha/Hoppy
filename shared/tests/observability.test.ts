import { context, Span, trace } from '@opentelemetry/api';
import express, { Request, Response } from 'express';
import request from 'supertest';

import {
  createStructuredLogger,
  getRequestContext,
  initTracing,
  requestContextMiddleware,
  runWithRequestContext,
  shutdownTracing,
} from '../src/utils';

describe('Shared Tracing & Correlated Structured Logging', () => {
  afterAll(async () => {
    await shutdownTracing();
  });

  describe('requestContextMiddleware', () => {
    let app: express.Express;

    beforeEach(() => {
      app = express();
      app.use(requestContextMiddleware);

      app.get('/test-context', (_req: Request, res: Response) => {
        const ctx = getRequestContext();
        res.status(200).json({
          requestId: ctx?.requestId,
          correlationId: ctx?.correlationId,
          traceparent: ctx?.traceparent,
          traceId: ctx?.traceId,
          spanId: ctx?.spanId,
        });
      });
    });

    it('generates correlationId and W3C traceparent when none provided', async () => {
      const res = await request(app).get('/test-context');
      expect(res.status).toBe(200);

      // Verify response headers
      expect(res.headers['x-request-id']).toBeDefined();
      expect(res.headers['x-correlation-id']).toBeDefined();

      // Verify context values
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
      expect(res.body.correlationId).toBe(res.headers['x-correlation-id']);
      expect(res.body.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
      expect(res.body.traceId).toHaveLength(32);
      expect(res.body.spanId).toHaveLength(16);
    });

    it('preserves incoming X-Correlation-ID and W3C traceparent across the request', async () => {
      const incomingCorrelationId = 'c0ffee00-1234-5678-9abc-def012345678';
      const incomingTraceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';

      const res = await request(app)
        .get('/test-context')
        .set('x-correlation-id', incomingCorrelationId)
        .set('traceparent', incomingTraceparent);

      expect(res.status).toBe(200);
      expect(res.headers['x-correlation-id']).toBe(incomingCorrelationId);
      expect(res.body.correlationId).toBe(incomingCorrelationId);
      expect(res.body.traceparent).toBe(incomingTraceparent);
      expect(res.body.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
      expect(res.body.spanId).toBe('00f067aa0ba902b7');
    });
  });

  describe('createStructuredLogger', () => {
    it('creates a logger emitting structured JSON with service and timestamp', (done) => {
      const capturedLogs: Record<string, unknown>[] = [];
      const logger = createStructuredLogger({
        serviceName: 'test-logger-service',
        level: 'info',
      });

      // Intercept winston transport write
      const originalWrite = logger.write.bind(logger);
      logger.write = (info: Record<string, unknown>) => {
        capturedLogs.push(info);
        return originalWrite(info);
      };

      runWithRequestContext(
        {
          requestId: 'req-abc-123',
          correlationId: 'corr-xyz-789',
          traceId: '12345678901234567890123456789012',
          spanId: '1234567890123456',
        },
        () => {
          logger.info('Structured test message', { extraField: 'hoppy' });
          expect(capturedLogs.length).toBeGreaterThan(0);
          const logged = capturedLogs[0];
          expect(logged.service).toBe('test-logger-service');
          expect(logged.message).toBe('Structured test message');
          expect(logged.requestId).toBe('req-abc-123');
          expect(logged.correlationId).toBe('corr-xyz-789');
          expect(logged.traceId).toBe('12345678901234567890123456789012');
          expect(logged.spanId).toBe('1234567890123456');
          expect(logged.extraField).toBe('hoppy');
          done();
        },
      );
    });

    it('attaches traceId and spanId from active OpenTelemetry span', (done) => {
      const capturedLogs: Record<string, unknown>[] = [];
      const logger = createStructuredLogger('otel-service');

      const originalWrite = logger.write.bind(logger);
      logger.write = (info: Record<string, unknown>) => {
        capturedLogs.push(info);
        return originalWrite(info);
      };

      // Mock an active span in context
      const mockSpan = {
        spanContext: () => ({
          traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          spanId: 'bbbbbbbbbbbbbbbb',
          traceFlags: 1,
        }),
      } as unknown as Span;

      context.with(trace.setSpan(context.active(), mockSpan), () => {
        logger.info('Message inside active span');
        expect(capturedLogs.length).toBeGreaterThan(0);
        const logged = capturedLogs[0];
        expect(logged.traceId).toBe('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
        expect(logged.spanId).toBe('bbbbbbbbbbbbbbbb');
        done();
      });
    });
  });

  describe('initTracing & shutdownTracing', () => {
    it('initializes and terminates safely in test environment without throwing', async () => {
      const sdk = initTracing({ serviceName: 'test-trace-service', enabled: false });
      expect(sdk).toBeNull();
      await expect(shutdownTracing()).resolves.not.toThrow();
    });
  });
});
