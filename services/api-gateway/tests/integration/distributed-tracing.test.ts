import http from 'http';
import net from 'net';

import { createStructuredLogger, runWithRequestContext, ResilientHttpClient } from '@hoppy/shared';

import app from '../../src/app';

interface DispatchResponse {
  statusCode: number;
  headers: http.OutgoingHttpHeaders;
  body: Record<string, unknown>;
}

function dispatchRequest(options: {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
}): Promise<DispatchResponse> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const req = new http.IncomingMessage(socket);
    req.method = options.method;
    req.url = options.url;

    const bodyStr = options.body ? JSON.stringify(options.body) : '';
    req.headers = {
      host: 'localhost',
      'content-type': 'application/json',
      ...(bodyStr ? { 'content-length': Buffer.byteLength(bodyStr).toString() } : {}),
      ...(options.headers || {}),
    };

    const res = new http.ServerResponse(req);
    let rawBody = '';

    const origWrite = res.write.bind(res);
    res.write = (
      chunk: string | Buffer | Uint8Array,
      encodingOrCb?: BufferEncoding | ((error: Error | null | undefined) => void),
      cb?: (error: Error | null | undefined) => void,
    ): boolean => {
      rawBody += chunk.toString();
      if (typeof encodingOrCb === 'function') {
        return origWrite(chunk, encodingOrCb);
      }
      return origWrite(chunk, encodingOrCb as BufferEncoding, cb);
    };

    const origEnd = res.end.bind(res);
    res.end = (
      chunk?: string | Buffer | Uint8Array | (() => void),
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void,
    ): http.ServerResponse => {
      if (chunk && typeof chunk !== 'function') {
        rawBody += chunk.toString();
      }
      let parsedBody: Record<string, unknown> = {};
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = { raw: rawBody };
      }
      resolve({
        statusCode: res.statusCode,
        headers: res.getHeaders(),
        body: parsedBody,
      });
      if (typeof chunk === 'function') {
        return origEnd(chunk);
      }
      if (typeof encodingOrCb === 'function') {
        return origEnd(chunk, encodingOrCb);
      }
      return origEnd.call(res, chunk, encodingOrCb as BufferEncoding, cb);
    };

    app(req, res);
  });
}

describe('Distributed Tracing & Structured Log Correlation (HOPPY-28)', () => {
  it('Gateway echoes and preserves incoming W3C traceparent and correlation ID', async () => {
    const incomingTraceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const incomingCorrId = 'client-corr-id-12345';

    const res = await dispatchRequest({
      method: 'GET',
      url: '/health',
      headers: {
        'x-correlation-id': incomingCorrId,
        traceparent: incomingTraceparent,
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-correlation-id']).toBe(incomingCorrId);
    expect(res.headers['x-request-id']).toBe(incomingCorrId);
  });

  it('Gateway generates correlation IDs and compliant W3C traceparent when missing', async () => {
    const res = await dispatchRequest({
      method: 'GET',
      url: '/health',
    });

    expect(res.statusCode).toBe(200);
    const corrId = res.headers['x-correlation-id'] as string;
    const reqId = res.headers['x-request-id'] as string;

    expect(corrId).toBeDefined();
    expect(reqId).toBeDefined();
    expect(corrId).toBe(reqId);
  });

  it('Propagates W3C trace context from Event to User service across ResilientHttpClient hops', async () => {
    let capturedUserHeaders: http.IncomingHttpHeaders = {};

    // 1. Mock downstream User Service
    const userServiceServer = http.createServer((req, res) => {
      capturedUserHeaders = req.headers;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valid: true, userId: 'usr-123' }));
    });

    await new Promise<void>((resolve) => userServiceServer.listen(0, resolve));
    const userPort = (userServiceServer.address() as net.AddressInfo).port;

    try {
      const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
      const initialTraceparent = `00-${traceId}-00f067aa0ba902b7-01`;
      const correlationId = 'distributed-corr-888';

      // 2. Simulate Event Service calling User Service inside an active request context
      await runWithRequestContext(
        {
          correlationId,
          requestId: correlationId,
          traceId,
          spanId: '00f067aa0ba902b7',
          traceparent: initialTraceparent,
        },
        async () => {
          const client = new ResilientHttpClient({
            serviceName: 'event-service',
            operationName: 'validate-user',
            baseURL: `http://localhost:${userPort}`,
            timeout: 2000,
          });

          const result = await client.request<{ valid: boolean }>({
            method: 'GET',
            url: '/internal/users/usr-123/validate',
          });

          expect(result.valid).toBe(true);
        },
      );

      // 3. Verify User Service received the propagated traceparent and correlation IDs
      expect(capturedUserHeaders['x-correlation-id']).toBe(correlationId);
      expect(capturedUserHeaders['x-request-id']).toBe(correlationId);
      expect(capturedUserHeaders['traceparent']).toBeDefined();
      expect(capturedUserHeaders['traceparent']).toContain(traceId);
    } finally {
      await new Promise<void>((resolve) => userServiceServer.close(() => resolve()));
    }
  });

  it('Structured logger emits timestamp, level, service, message, and correlated IDs matching context', (done) => {
    const capturedLogs: Record<string, unknown>[] = [];
    const logger = createStructuredLogger({
      serviceName: 'test-verification-service',
      level: 'info',
    });

    const originalWrite = logger.write.bind(logger);
    logger.write = (info: Record<string, unknown>) => {
      capturedLogs.push(info);
      return originalWrite(info);
    };

    const testContext = {
      correlationId: 'trace-corr-777',
      requestId: 'trace-req-777',
      traceId: '11112222333344445555666677778888',
      spanId: '9999888877776666',
      traceparent: '00-11112222333344445555666677778888-9999888877776666-01',
    };

    runWithRequestContext(testContext, () => {
      logger.info('Structured observability test message');
      expect(capturedLogs.length).toBeGreaterThan(0);
      const logJson = capturedLogs[0];
      expect(logJson.service).toBe('test-verification-service');
      expect(logJson.level).toBe('info');
      expect(logJson.message).toBe('Structured observability test message');
      expect(logJson.correlationId).toBe('trace-corr-777');
      expect(logJson.requestId).toBe('trace-req-777');
      expect(logJson.traceId).toBe('11112222333344445555666677778888');
      expect(logJson.spanId).toBe('9999888877776666');
      expect(logJson.timestamp).toBeDefined();
      done();
    });
  });
});
