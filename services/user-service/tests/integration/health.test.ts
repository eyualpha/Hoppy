import http from 'http';

import app from '../../src/app';

interface MockResponse {
  statusCode: number;
  headers: http.OutgoingHttpHeaders;
  body: Record<string, unknown>;
}

function dispatchRequest(options: {
  method: string;
  url: string;
  headers?: Record<string, string>;
}): Promise<MockResponse> {
  return new Promise((resolve) => {
    const req = new http.IncomingMessage(null as unknown as import('net').Socket);
    req.method = options.method;
    req.url = options.url;
    req.headers = { host: 'localhost', ...(options.headers || {}) };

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
        return (origWrite as (chunk: unknown, cb?: unknown) => boolean)(chunk, encodingOrCb);
      }
      return (origWrite as (chunk: unknown, enc?: unknown, cb?: unknown) => boolean)(
        chunk,
        encodingOrCb,
        cb,
      );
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
        return (origEnd as (cb?: unknown) => http.ServerResponse)(chunk);
      }
      if (typeof encodingOrCb === 'function') {
        return (origEnd as (chunk: unknown, cb?: unknown) => http.ServerResponse)(
          chunk,
          encodingOrCb,
        );
      }
      return (origEnd as (chunk?: unknown, enc?: unknown, cb?: unknown) => http.ServerResponse)(
        chunk,
        encodingOrCb,
        cb,
      );
    };

    app(req as unknown as import('express').Request, res as unknown as import('express').Response);
  });
}

describe('Health and Application Foundation', () => {
  it('GET /health should return 200 with service health status and timestamp', async () => {
    const res = await dispatchRequest({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('status', 'healthy');
    expect(res.body).toHaveProperty('service', 'user-service');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.body).toHaveProperty('uptime');
    expect(typeof res.body.uptime).toBe('number');
  });

  it('GET /health/ready should return readiness probe response with checks within 200ms', async () => {
    const start = Date.now();
    const res = await dispatchRequest({ method: 'GET', url: '/health/ready' });
    const duration = Date.now() - start;

    expect(duration).toBeLessThanOrEqual(200);
    expect([200, 503]).toContain(res.statusCode);
    expect(res.body).toHaveProperty('service', 'user-service');
    expect(res.body).toHaveProperty('checks');
    expect(res.body).toHaveProperty('timestamp');
  });

  it('GET /ready should alias /health/ready per PROJECT.md reconciliation', async () => {
    const res = await dispatchRequest({ method: 'GET', url: '/ready' });

    expect([200, 503]).toContain(res.statusCode);
    expect(res.body).toHaveProperty('service', 'user-service');
    expect(res.body).toHaveProperty('checks');
  });

  it('GET /api-docs.json should serve OpenAPI specification', async () => {
    const res = await dispatchRequest({ method: 'GET', url: '/api-docs.json' });

    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('openapi', '3.0.3');
    expect(res.body.info).toHaveProperty('title', 'Hoppy User Service API');
  });

  it('GET /metrics should expose Prometheus metrics in text format', async () => {
    const res = await dispatchRequest({ method: 'GET', url: '/metrics' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
  });
});
