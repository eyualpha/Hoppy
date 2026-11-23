import http from 'http';
import net from 'net';

import jwt from 'jsonwebtoken';

import app from '../../src/app';
import { config } from '../../src/config';

interface DispatchResponse {
  statusCode: number;
  headers: http.OutgoingHttpHeaders;
  body: {
    success?: boolean;
    status?: string;
    service?: string;
    message?: string;
    timestamp?: string;
    data?: Record<string, unknown>;
    [key: string]: unknown;
  };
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

    if (bodyStr) {
      process.nextTick(() => {
        req.push(bodyStr);
        req.push(null);
      });
    } else {
      process.nextTick(() => {
        req.push(null);
      });
    }
  });
}

describe('API Gateway Integration Tests', () => {
  describe('Health Check', () => {
    it('GET /health should return 200 with gateway health payload', async () => {
      const res = await dispatchRequest({ method: 'GET', url: '/health' });

      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('api-gateway');
      expect(res.body.timestamp).toBeDefined();
    });

    it('GET /health/ready should return readiness status bounded under 200ms', async () => {
      const start = Date.now();
      const res = await dispatchRequest({ method: 'GET', url: '/health/ready' });
      const duration = Date.now() - start;

      expect(duration).toBeLessThanOrEqual(200);
      expect([200, 503]).toContain(res.statusCode);
      expect(res.body.service).toBe('api-gateway');
      expect(res.body.checks).toBeDefined();
    });

    it('GET /ready should alias /health/ready per PROJECT.md reconciliation', async () => {
      const res = await dispatchRequest({ method: 'GET', url: '/ready' });

      expect([200, 503]).toContain(res.statusCode);
      expect(res.body.service).toBe('api-gateway');
      expect(res.body.checks).toBeDefined();
    });
  });

  describe('Graceful Recommendation Fallback (SRS NFR-REL-003)', () => {
    it('should return 200 with curated popular hobbies when Matching Service is unavailable', async () => {
      const validToken = jwt.sign(
        { userId: '123e4567-e89b-12d3-a456-426614174000', email: 'test@example.com' },
        config.jwt.accessSecret,
      );

      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/recommendations/123e4567-e89b-12d3-a456-426614174000',
        headers: {
          authorization: `Bearer ${validToken}`,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.fallback).toBe(true);
      expect(Array.isArray(res.body.recommendations)).toBe(true);
      expect((res.body.recommendations as Array<{ hobbyId: string }>).length).toBeGreaterThan(0);
      expect((res.body.recommendations as Array<{ hobbyId: string }>)[0]).toHaveProperty('hobbyId');
      expect((res.body.recommendations as Array<{ name: string }>)[0]).toHaveProperty('name');
      expect((res.body.recommendations as Array<{ score: number }>)[0]).toHaveProperty('score');
    });
  });

  describe('Route Not Found (404 Fallback)', () => {
    it('should return 404 for unknown endpoints', async () => {
      const res = await dispatchRequest({ method: 'GET', url: '/api/nonexistent-route' });

      expect(res.statusCode).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Route not found');
    });
  });

  describe('CORS and Request ID Propagation', () => {
    it('should attach X-Request-ID and X-Correlation-ID to response headers', async () => {
      const res = await dispatchRequest({ method: 'GET', url: '/health' });

      expect(res.headers['x-request-id']).toBeDefined();
      expect(res.headers['x-correlation-id']).toBeDefined();
      expect(res.headers['x-request-id']).toBe(res.headers['x-correlation-id']);
    });

    it('should preserve and echo incoming x-correlation-id', async () => {
      const customCorrelationId = 'client-correlation-uuid-1234';
      const res = await dispatchRequest({
        method: 'GET',
        url: '/health',
        headers: { 'x-correlation-id': customCorrelationId },
      });

      expect(res.headers['x-correlation-id']).toBe(customCorrelationId);
      expect(res.headers['x-request-id']).toBe(customCorrelationId);
    });

    it('OPTIONS request should be allowed through for CORS preflight', async () => {
      const res = await dispatchRequest({
        method: 'OPTIONS',
        url: '/api/users/profile',
        headers: {
          origin: 'http://localhost:3000',
          'access-control-request-method': 'GET',
        },
      });

      expect([200, 204]).toContain(res.statusCode);
      expect(res.headers['access-control-allow-origin']).toBeDefined();
    });
  });

  describe('Gateway Authentication Controls', () => {
    it('should reject protected /api/users/profile when token is missing with 401', async () => {
      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/users/profile',
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Access token required');
    });

    it('should reject protected /api/users/profile when token is invalid with 401', async () => {
      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/users/profile',
        headers: { authorization: 'Bearer invalid.fake.token' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid or expired token');
    });

    it('should reject protected /api/users/profile when token is expired with 401', async () => {
      const expiredToken = jwt.sign(
        { userId: 'user-uuid', email: 'user@example.com' },
        config.jwt.accessSecret,
        { expiresIn: -10, algorithm: 'HS256' },
      );

      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/users/profile',
        headers: { authorization: `Bearer ${expiredToken}` },
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid or expired token');
    });

    it('should reject protected /api/notifications when token is missing with 401', async () => {
      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/notifications',
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Access token required');
    });
  });

  describe('Upstream Failure Handling (502 Bad Gateway)', () => {
    it('should return 502 Bad Gateway when upstream microservice is unavailable', async () => {
      // /api/users/register is public, so it passes auth and attempts proxying to upstream target
      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/register',
        body: { email: 'test@example.com' },
      });

      expect(res.statusCode).toBe(502);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Bad gateway — upstream service unavailable');
    });
  });
});
