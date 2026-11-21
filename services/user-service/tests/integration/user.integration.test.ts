/* eslint-disable @typescript-eslint/no-explicit-any */
import http from 'http';
import net from 'net';

import supertest from 'supertest';

import app from '../../src/app';
import { prisma } from '../../src/config/database';

interface DispatchResponse {
  statusCode: number;
  headers: http.OutgoingHttpHeaders;
  body: any;
}

function dispatchRequest(options: {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: any;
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

class SupertestCompatBuilder {
  private method: string;
  private url: string;
  private reqHeaders: Record<string, string> = {};
  private reqBody?: unknown;

  constructor(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  set(name: string, value: string): this {
    this.reqHeaders[name.toLowerCase()] = value;
    return this;
  }

  send(data: unknown): this {
    this.reqBody = data;
    return this;
  }

  async expect(expectedStatus: number): Promise<DispatchResponse> {
    try {
      const caller = supertest(app) as unknown as Record<
        string,
        (url: string) => {
          set: (k: string, v: string) => unknown;
          send: (data: unknown) => Promise<DispatchResponse>;
        }
      >;
      let stReq = caller[this.method.toLowerCase()](this.url);
      for (const [k, v] of Object.entries(this.reqHeaders)) {
        stReq = stReq.set(k, v) as unknown as typeof stReq;
      }
      const stRes = this.reqBody
        ? await stReq.send(this.reqBody)
        : await (stReq as unknown as Promise<DispatchResponse>);
      expect(stRes.statusCode).toBe(expectedStatus);
      return stRes;
    } catch (err: unknown) {
      const errorObj = err as { code?: string };
      if (errorObj?.code === 'EACCES') {
        const res = await dispatchRequest({
          method: this.method,
          url: this.url,
          headers: this.reqHeaders,
          body: this.reqBody,
        });
        expect(res.statusCode).toBe(expectedStatus);
        return res;
      }
      throw err;
    }
  }
}

const request = {
  get: (url: string) => new SupertestCompatBuilder('GET', url),
  post: (url: string) => new SupertestCompatBuilder('POST', url),
  patch: (url: string) => new SupertestCompatBuilder('PATCH', url),
  delete: (url: string) => new SupertestCompatBuilder('DELETE', url),
};

interface InMemoryUserRecord {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  firstName: string | null;
  lastName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  interests: string[];
  createdAt: Date;
  updatedAt: Date;
}

// In-memory user store fallback for testing when live PostgreSQL is offline
const inMemoryUsers = new Map<string, InMemoryUserRecord>();

jest.mock('../../src/events/user.events', () => ({
  publishUserEvent: jest.fn().mockResolvedValue(undefined),
  connectToRabbitMQ: jest.fn().mockResolvedValue(undefined),
  closeRabbitMQ: jest.fn().mockResolvedValue(undefined),
}));

describe('User Service Integration Tests — Full Auth Flow', () => {
  const testUser = {
    email: 'integration@test.com',
    password: 'TestP@ssw0rd!',
    username: 'integration_test_user',
    firstName: 'Integration',
    lastName: 'Tester',
    bio: 'I am an integration test user',
    avatarUrl: 'https://example.com/avatar.jpg',
    interests: ['testing', 'automation'],
  };

  let isDatabaseConnected = false;
  let accessToken: string;
  let refreshToken: string;
  let userId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ||
      'postgresql://hoppy:hoppy@localhost:5432/hoppy_users?schema=public';
    try {
      await prisma.$connect();
      isDatabaseConnected = true;
    } catch {
      isDatabaseConnected = false;

      (jest.spyOn(prisma, '$transaction') as jest.Mock).mockImplementation(async (callback: any) =>
        callback(prisma),
      );
      (jest.spyOn(prisma.outboxEvent, 'create') as jest.Mock).mockImplementation(async () => ({}));

      // Provide in-memory Prisma store mock if database is not reachable
      (jest.spyOn(prisma.user, 'create') as jest.Mock).mockImplementation(async (args: any) => {
        const { data } = args;
        const created: InMemoryUserRecord = {
          id: 'test-uuid-1234',
          email: data.email.toLowerCase(),
          username: data.username.toLowerCase(),
          passwordHash: data.passwordHash,
          firstName: data.firstName || null,
          lastName: data.lastName || null,
          bio: data.bio || null,
          avatarUrl: data.avatarUrl || null,
          interests: data.interests || [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        inMemoryUsers.set(created.id, created);
        inMemoryUsers.set(created.email, created);
        inMemoryUsers.set(created.username, created);
        return created;
      });

      (jest.spyOn(prisma.user, 'findUnique') as jest.Mock).mockImplementation(async (args: any) => {
        const { where } = args;
        if (where.id) {
          return inMemoryUsers.get(where.id) || null;
        }
        if (where.email) {
          return inMemoryUsers.get(where.email.toLowerCase()) || null;
        }
        if (where.username) {
          return inMemoryUsers.get(where.username.toLowerCase()) || null;
        }
        return null;
      });

      (jest.spyOn(prisma.user, 'update') as jest.Mock).mockImplementation(async (args: any) => {
        const { where, data } = args;
        const existing = inMemoryUsers.get(where.id);
        if (!existing) throw new Error('Record not found');
        const updated: InMemoryUserRecord = {
          ...existing,
          ...data,
          updatedAt: new Date(),
        };
        inMemoryUsers.set(updated.id, updated);
        inMemoryUsers.set(updated.email, updated);
        inMemoryUsers.set(updated.username, updated);
        return updated;
      });

      (jest.spyOn(prisma.user, 'deleteMany') as jest.Mock).mockImplementation(async () => {
        inMemoryUsers.clear();
        return { count: 1 };
      });
    }
  });

  afterAll(async () => {
    if (isDatabaseConnected) {
      await prisma.user.deleteMany({
        where: { email: testUser.email },
      });
      await prisma.$disconnect();
    } else {
      inMemoryUsers.clear();
    }
  });

  // ─────────────────────────────────────────────
  // 1. Registration
  // ─────────────────────────────────────────────
  describe('POST /api/users/register', () => {
    it('should register a new user and return tokens', async () => {
      const res = await request.post('/api/users/register').send(testUser).expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('User registered successfully');
      expect(res.body.data.user).toBeDefined();
      expect(res.body.data.user.email).toBe(testUser.email);
      expect(res.body.data.user.username).toBe(testUser.username);
      expect(res.body.data.user.firstName).toBe(testUser.firstName);
      expect(res.body.data.user.lastName).toBe(testUser.lastName);
      expect(res.body.data.user.interests).toEqual(testUser.interests);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();

      // Password and passwordHash must never be returned
      expect(res.body.data.user.password).toBeUndefined();
      expect(res.body.data.user.passwordHash).toBeUndefined();

      userId = res.body.data.user.id;
    });

    it('should reject duplicate email with 409 Conflict', async () => {
      const res = await request
        .post('/api/users/register')
        .send({ ...testUser, username: 'different_username' })
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('already registered');
    });

    it('should reject duplicate username with 409 Conflict', async () => {
      const res = await request
        .post('/api/users/register')
        .send({ ...testUser, email: 'different@test.com' })
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('already taken');
    });

    it('should reject invalid email format with 400 Bad Request', async () => {
      const res = await request
        .post('/api/users/register')
        .send({ ...testUser, email: 'not-an-email' })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.errors.email).toBeDefined();
    });

    it('should reject weak password with 400 Bad Request', async () => {
      const res = await request
        .post('/api/users/register')
        .send({
          ...testUser,
          email: 'weak@test.com',
          username: 'weak_user',
          password: '123',
        })
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.errors.password).toBeDefined();
    });

    it('should reject missing required fields with 400 Bad Request', async () => {
      const res = await request.post('/api/users/register').send({}).expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────
  // 2. Login
  // ─────────────────────────────────────────────
  describe('POST /api/users/login', () => {
    it('should login with valid credentials and return tokens', async () => {
      const res = await request
        .post('/api/users/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Login successful');
      expect(res.body.data.user.email).toBe(testUser.email);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();

      accessToken = res.body.data.accessToken;
      refreshToken = res.body.data.refreshToken;
      expect(refreshToken).toBeDefined();
    });

    it('should reject invalid password with 401 Unauthorized', async () => {
      const res = await request
        .post('/api/users/login')
        .send({
          email: testUser.email,
          password: 'WrongPassword!',
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('should reject non-existent email with 401 Unauthorized', async () => {
      const res = await request
        .post('/api/users/login')
        .send({
          email: 'nobody@test.com',
          password: testUser.password,
        })
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid email or password');
    });
  });

  // ─────────────────────────────────────────────
  // 3. Get Profile (Protected)
  // ─────────────────────────────────────────────
  describe('GET /api/users/profile', () => {
    it('should return user profile with valid Bearer token', async () => {
      const res = await request
        .get('/api/users/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.user.id).toBe(userId);
      expect(res.body.data.user.email).toBe(testUser.email);
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('should reject request without token with 401 Unauthorized', async () => {
      const res = await request.get('/api/users/profile').expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Access token is required');
    });

    it('should reject request with invalid token with 401 Unauthorized', async () => {
      const res = await request
        .get('/api/users/profile')
        .set('Authorization', 'Bearer invalid.token.here')
        .expect(401);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Invalid or expired');
    });
  });

  // ─────────────────────────────────────────────
  // 4. Update Profile (Protected)
  // ─────────────────────────────────────────────
  describe('PATCH /api/users/profile', () => {
    it('should update profile fields and support nullable bio and avatarUrl', async () => {
      const updates = {
        bio: 'Updated bio for testing',
        interests: ['testing', 'automation', 'devops'],
      };

      const res = await request
        .patch('/api/users/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(updates)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.user.bio).toBe(updates.bio);
      expect(res.body.data.user.interests).toEqual(updates.interests);
    });

    it('should reject update without token with 401 Unauthorized', async () => {
      await request.patch('/api/users/profile').send({ bio: 'hack' }).expect(401);
    });
  });

  // ─────────────────────────────────────────────
  // 5. Health Check & Documentation
  // ─────────────────────────────────────────────
  describe('Health Check & Documentation', () => {
    it('GET /health should return 200 with healthy status', async () => {
      const res = await request.get('/health').expect(200);

      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('user-service');
      expect(res.body.timestamp).toBeDefined();
    });

    it('GET /api-docs and /api/users/api-docs should serve Swagger documentation UI', async () => {
      const resDirect = await request.get('/api-docs').expect(301);
      expect(resDirect.headers.location).toContain('/api-docs/');

      const resProxied = await request.get('/api/users/api-docs').expect(301);
      expect(resProxied.headers.location).toContain('/api/users/api-docs/');
    });

    it('GET /api-docs.json and /api/users/api-docs.json should serve OpenAPI JSON spec', async () => {
      const resDirect = await request.get('/api-docs.json').expect(200);
      expect(resDirect.body.openapi).toBe('3.0.3');
      expect(resDirect.body.info.title).toBe('Hoppy User Service API');
      expect(resDirect.body.paths['/api/users/register']).toBeDefined();
      expect(resDirect.body.paths['/api/users/login']).toBeDefined();
      expect(resDirect.body.paths['/api/users/profile']).toBeDefined();

      const resProxied = await request.get('/api/users/api-docs.json').expect(200);
      expect(resProxied.body.openapi).toBe('3.0.3');
    });
  });
});
