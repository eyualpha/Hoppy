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
    data?: any;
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

  describe('Swagger & OpenAPI Documentation Access through Gateway', () => {
    it.each([
      '/api/users/api-docs',
      '/api/users/api-docs.json',
      '/api-docs',
      '/api-docs.json',
    ])('should allow %s without 401 authentication challenge', async (docUrl) => {
      // Passes auth middleware without 401 and attempts proxying to upstream User Service (yielding 502 when offline)
      const res = await dispatchRequest({
        method: 'GET',
        url: docUrl,
      });

      expect(res.statusCode).not.toBe(401);
      expect([200, 301, 502]).toContain(res.statusCode);
    });
  });

  describe('Register → Login → Profile Flow through Gateway (with upstream mock)', () => {
    let mockReqSpy: jest.SpyInstance;
    let lastUpstreamHeaders: Record<string, any> = {};
    let lastUpstreamPath = '';
    let lastUpstreamMethod = '';
    let lastUpstreamBody: any = null;

    beforeEach(() => {
      lastUpstreamHeaders = {};
      lastUpstreamPath = '';
      lastUpstreamMethod = '';
      lastUpstreamBody = null;

      mockReqSpy = jest.spyOn(http, 'request').mockImplementation((...args: any[]) => {
        const options = (typeof args[0] === 'string' ? new URL(args[0]) : args[0]) || {};
        lastUpstreamPath = options.path || options.pathname || '';
        lastUpstreamMethod = options.method || 'GET';
        lastUpstreamHeaders = options.headers || {};

        const { PassThrough } = require('stream');
        const clientReq: any = new PassThrough();
        clientReq.setHeader = (name: string, val: any) => {
          lastUpstreamHeaders[name.toLowerCase()] = val;
        };
        clientReq.getHeader = (name: string) => lastUpstreamHeaders[name.toLowerCase()];
        clientReq.removeHeader = (name: string) => {
          delete lastUpstreamHeaders[name.toLowerCase()];
        };
        clientReq.headersSent = false;

        let capturedData = '';
        clientReq.on('data', (c: any) => {
          capturedData += c.toString();
        });

        const sendUpstreamResponse = () => {
          try {
            lastUpstreamBody = JSON.parse(capturedData);
          } catch {
            lastUpstreamBody = capturedData;
          }

          const proxyRes: any = new PassThrough();
          proxyRes.statusCode = 200;
          proxyRes.headers = { 'content-type': 'application/json' };

          let responsePayload: any = { success: true };

          if (lastUpstreamPath === '/api/users/register') {
            proxyRes.statusCode = 201;
            responsePayload = {
              success: true,
              message: 'User registered successfully',
              data: {
                user: { id: 'user-gw-1234', email: 'gateway_test@example.com', username: 'gateway_user' },
                accessToken: 'mock-access-token',
                refreshToken: 'mock-refresh-token',
              },
            };
          } else if (lastUpstreamPath === '/api/users/login') {
            proxyRes.statusCode = 200;
            responsePayload = {
              success: true,
              message: 'Login successful',
              data: {
                user: { id: 'user-gw-1234', email: 'gateway_test@example.com' },
                accessToken: 'mock-access-token',
                refreshToken: 'mock-refresh-token',
              },
            };
          } else if (lastUpstreamPath === '/api/users/profile' && lastUpstreamMethod === 'GET') {
            proxyRes.statusCode = 200;
            responsePayload = {
              success: true,
              data: {
                user: {
                  id: lastUpstreamHeaders['x-user-id'] || 'user-gw-1234',
                  email: 'gateway_test@example.com',
                  username: 'gateway_user',
                },
              },
            };
          } else if (lastUpstreamPath === '/api/users/profile' && lastUpstreamMethod === 'PATCH') {
            proxyRes.statusCode = 200;
            responsePayload = {
              success: true,
              data: {
                user: {
                  id: lastUpstreamHeaders['x-user-id'] || 'user-gw-1234',
                  ...(typeof lastUpstreamBody === 'object' ? lastUpstreamBody : {}),
                },
              },
            };
          }

          clientReq.emit('response', proxyRes);
          proxyRes.write(JSON.stringify(responsePayload));
          proxyRes.end();
        };

        // Respond asynchronously on next tick so fixRequestBody has run
        setImmediate(sendUpstreamResponse);

        return clientReq;
      });
    });

    afterEach(() => {
      mockReqSpy.mockRestore();
    });

    it('should proxy POST /api/users/register preserving path, body and returning 201', async () => {
      const regPayload = {
        email: 'gateway_test@example.com',
        password: 'SecureP@ssword1!',
        username: 'gateway_user',
        firstName: 'Gateway',
        lastName: 'Tester',
      };

      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/register',
        body: regPayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('gateway_test@example.com');
      expect(lastUpstreamPath).toBe('/api/users/register');
      expect(lastUpstreamBody.email).toBe('gateway_test@example.com');
      expect(lastUpstreamHeaders['x-correlation-id']).toBeDefined();
      expect(lastUpstreamHeaders['x-request-id']).toBeDefined();
      expect(lastUpstreamHeaders['x-user-id']).toBeUndefined();
    });

    it('should proxy POST /api/users/login preserving path, body and returning 200 with tokens', async () => {
      const loginPayload = {
        email: 'gateway_test@example.com',
        password: 'SecureP@ssword1!',
      };

      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/login',
        body: loginPayload,
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      expect(lastUpstreamPath).toBe('/api/users/login');
      expect(lastUpstreamBody.email).toBe('gateway_test@example.com');
    });

    it('should proxy GET /api/users/profile with verified JWT and forward x-user-id to upstream', async () => {
      const token = jwt.sign(
        { userId: 'authenticated-user-777', email: 'gateway_test@example.com' },
        config.jwt.accessSecret,
        { expiresIn: '15m', algorithm: 'HS256' },
      );

      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
          // Untrusted client header that Gateway must overwrite with verified identity
          'x-user-id': 'spoofed-attacker-id',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(lastUpstreamPath).toBe('/api/users/profile');
      expect(lastUpstreamHeaders['x-user-id']).toBe('authenticated-user-777');
    });

    it('should proxy PATCH /api/users/profile with verified JWT, preserving body and x-user-id', async () => {
      const token = jwt.sign(
        { userId: 'authenticated-user-777', email: 'gateway_test@example.com' },
        config.jwt.accessSecret,
        { expiresIn: '15m', algorithm: 'HS256' },
      );

      const patchPayload = {
        bio: 'Updated bio via Gateway',
        interests: ['hiking', 'music'],
      };

      const res = await dispatchRequest({
        method: 'PATCH',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: patchPayload,
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(lastUpstreamPath).toBe('/api/users/profile');
      expect(lastUpstreamHeaders['x-user-id']).toBe('authenticated-user-777');
      expect(lastUpstreamBody.bio).toBe('Updated bio via Gateway');
      expect(lastUpstreamBody.interests).toEqual(['hiking', 'music']);
    });
  });
});
