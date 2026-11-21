import http from 'http';
import net from 'net';

import bcrypt from 'bcrypt';

import app from '../../src/app';
import { prisma } from '../../src/config/database';
import { generateAccessToken } from '../../src/utils/jwt.utils';

jest.mock('../../src/config/database', () => {
  const user = {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const outboxEvent = { create: jest.fn() };

  return {
    prisma: {
      user,
      outboxEvent,
      $transaction: jest.fn(
        (
          callback: (transaction: {
            user: typeof user;
            outboxEvent: typeof outboxEvent;
          }) => unknown,
        ) => callback({ user, outboxEvent }),
      ),
      $connect: jest.fn().mockResolvedValue(undefined),
      $disconnect: jest.fn().mockResolvedValue(undefined),
    },
  };
});

jest.mock('../../src/events/user.events', () => ({
  publishUserEvent: jest.fn().mockResolvedValue(undefined),
  connectToRabbitMQ: jest.fn().mockResolvedValue(undefined),
  closeRabbitMQ: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../src/config/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

interface DispatchResponse {
  statusCode: number;
  headers: http.OutgoingHttpHeaders;
  body: {
    success?: boolean;
    message?: string;
    errors?: Record<string, unknown>;
    data?: {
      user?: Record<string, unknown>;
      accessToken?: string;
      refreshToken?: string;
    };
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

describe('Authentication Routes Integration', () => {
  const mockUserRecord = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    email: 'integration@example.com',
    username: 'integration_user',
    passwordHash: '$2b$12$e/a97fXU0D3bXy823298euSomeBcryptHashString...',
    firstName: 'Integration',
    lastName: 'Test',
    bio: 'Test bio',
    avatarUrl: 'https://example.com/avatar.jpg',
    interests: ['testing'],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/users/register', () => {
    const validBody = {
      email: 'NewUser@example.COM',
      password: 'StrongPassword123!',
      username: 'new_user',
      firstName: 'New',
      lastName: 'User',
      bio: 'Ready to discover hobbies',
      avatarUrl: 'https://example.com/pic.png',
      interests: ['coding'],
    };

    it('should return 201 with tokens and safe user data, omitting passwordHash', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.user.create as jest.Mock).mockResolvedValue({
        ...mockUserRecord,
        email: 'newuser@example.com',
        username: 'new_user',
      });

      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/register',
        body: validBody,
      });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data?.user).toBeDefined();
      expect(res.body.data?.user).not.toHaveProperty('passwordHash');
      expect(res.body.data?.user).not.toHaveProperty('password');
      expect(res.body.data?.accessToken).toBeDefined();
      expect(res.body.data?.refreshToken).toBeDefined();
    });

    it('should return 400 when registration fields violate validation rules', async () => {
      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/register',
        body: {
          email: 'invalid-email',
          password: 'weak',
          username: 'u',
        },
      });

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
      expect(res.body.errors).toBeDefined();
    });

    it('should return 409 Conflict if email is already taken', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(mockUserRecord);

      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/register',
        body: validBody,
      });

      expect(res.statusCode).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Email already registered');
    });
  });

  describe('POST /api/users/login', () => {
    it('should return 200 with tokens and safe user for valid credentials', async () => {
      const plainPassword = 'CorrectPassword123!';
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(plainPassword, salt);

      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        ...mockUserRecord,
        passwordHash: hash,
      });

      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/login',
        body: {
          email: 'integration@example.com',
          password: plainPassword,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data?.user).not.toHaveProperty('passwordHash');
      expect(res.body.data?.accessToken).toBeDefined();
      expect(res.body.data?.refreshToken).toBeDefined();
    });

    it('should return 401 when password is wrong', async () => {
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash('OriginalPass123!', salt);

      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        ...mockUserRecord,
        passwordHash: hash,
      });

      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/login',
        body: {
          email: 'integration@example.com',
          password: 'WrongPassword!',
        },
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('should return identical 401 when email does not exist', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);

      const res = await dispatchRequest({
        method: 'POST',
        url: '/api/users/login',
        body: {
          email: 'nonexistent@example.com',
          password: 'AnyPassword123!',
        },
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid email or password');
    });
  });

  describe('GET /api/users/profile', () => {
    it('should return 200 with profile for valid Bearer token', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(mockUserRecord);

      const token = generateAccessToken({
        userId: mockUserRecord.id,
        email: mockUserRecord.email,
      });

      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data?.user?.id).toBe(mockUserRecord.id);
      expect(res.body.data?.user).not.toHaveProperty('passwordHash');
    });

    it('should return 401 when Authorization header is missing', async () => {
      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/users/profile',
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Access token is required');
    });

    it('should return 404 when authenticated user is not found in database', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);

      const token = generateAccessToken({
        userId: 'missing-user-uuid',
        email: 'missing@example.com',
      });

      const res = await dispatchRequest({
        method: 'GET',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(res.statusCode).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('User not found');
    });
  });

  describe('PATCH /api/users/profile', () => {
    it('should return 200 with updated safe profile and support nullable bio and avatarUrl', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(mockUserRecord); // findById
      (prisma.user.update as jest.Mock).mockResolvedValueOnce({
        ...mockUserRecord,
        bio: null,
        avatarUrl: null,
        interests: ['gardening'],
      });

      const token = generateAccessToken({
        userId: mockUserRecord.id,
        email: mockUserRecord.email,
      });

      const res = await dispatchRequest({
        method: 'PATCH',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: {
          bio: null,
          avatarUrl: null,
          interests: ['gardening'],
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data?.user?.bio).toBeNull();
      expect(res.body.data?.user?.avatarUrl).toBeNull();
      expect(res.body.data?.user).not.toHaveProperty('passwordHash');
    });

    it('should accept unchanged own username', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(mockUserRecord); // findById
      (prisma.user.update as jest.Mock).mockResolvedValueOnce(mockUserRecord);

      const token = generateAccessToken({
        userId: mockUserRecord.id,
        email: mockUserRecord.email,
      });

      const res = await dispatchRequest({
        method: 'PATCH',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: {
          username: mockUserRecord.username,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should return 409 Conflict if new username belongs to another user', async () => {
      (prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockUserRecord) // findById
        .mockResolvedValueOnce({
          ...mockUserRecord,
          id: 'another-user-uuid',
          username: 'taken_user',
        }); // findByUsername

      const token = generateAccessToken({
        userId: mockUserRecord.id,
        email: mockUserRecord.email,
      });

      const res = await dispatchRequest({
        method: 'PATCH',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: {
          username: 'taken_user',
        },
      });

      expect(res.statusCode).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Username already taken');
    });

    it('should return 400 when patch payload fails validation', async () => {
      const token = generateAccessToken({
        userId: mockUserRecord.id,
        email: mockUserRecord.email,
      });

      const res = await dispatchRequest({
        method: 'PATCH',
        url: '/api/users/profile',
        headers: {
          authorization: `Bearer ${token}`,
        },
        body: {
          avatarUrl: 'not-a-valid-url',
          interests: Array.from({ length: 25 }, (_, i) => `interest-${i}`),
        },
      });

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
      expect(res.body.errors).toBeDefined();
    });

    it('should return 401 when Authorization header is missing on PATCH', async () => {
      const res = await dispatchRequest({
        method: 'PATCH',
        url: '/api/users/profile',
        body: { bio: 'New bio' },
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Absence of unspecified endpoints', () => {
    it('should return 404 for refresh rotation and logout endpoints (not specified in Phase 1)', async () => {
      const refreshRes = await dispatchRequest({
        method: 'POST',
        url: '/api/users/refresh',
      });
      expect(refreshRes.statusCode).toBe(404);

      const logoutRes = await dispatchRequest({
        method: 'POST',
        url: '/api/users/logout',
      });
      expect(logoutRes.statusCode).toBe(404);
    });
  });
});
