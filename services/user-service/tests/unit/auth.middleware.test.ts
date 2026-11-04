import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';

import { config } from '../../src/config';
import { logger } from '../../src/config/logger';
import { authMiddleware } from '../../src/middleware/auth.middleware';
import { generateAccessToken } from '../../src/utils/jwt.utils';

jest.mock('../../src/config/logger', () => ({
  logger: {
    warn: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}));

describe('authMiddleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let nextFn: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockReq = {
      headers: {},
    };
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFn = jest.fn();
  });

  it('should reject request when Authorization header is missing', () => {
    mockReq.headers = {};

    authMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(401);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Access token is required',
    });
    expect(nextFn).not.toHaveBeenCalled();
  });

  it('should reject request when Authorization header does not start with Bearer', () => {
    mockReq.headers = {
      authorization: 'Basic dXNlcjpwYXNz',
    };

    authMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(401);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Access token is required',
    });
    expect(nextFn).not.toHaveBeenCalled();
  });

  it('should reject request when Bearer token is empty or whitespace', () => {
    mockReq.headers = {
      authorization: 'Bearer   ',
    };

    authMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(401);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Access token is required',
    });
    expect(nextFn).not.toHaveBeenCalled();
  });

  it('should reject request when token is malformed', () => {
    mockReq.headers = {
      authorization: 'Bearer not-a-valid-jwt-token',
    };

    authMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(401);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Invalid or expired access token',
    });
    expect(logger.warn).toHaveBeenCalledWith(
      'JWT verification failed',
      expect.objectContaining({ error: expect.any(String) }),
    );
    expect(nextFn).not.toHaveBeenCalled();
  });

  it('should reject request when token is expired', () => {
    const expiredToken = jwt.sign(
      { userId: '123', email: 'user@example.com' },
      config.jwt.accessSecret,
      { expiresIn: -10, issuer: 'hoppy-user-service', algorithm: 'HS256' },
    );

    mockReq.headers = {
      authorization: `Bearer ${expiredToken}`,
    };

    authMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(401);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Invalid or expired access token',
    });
    expect(nextFn).not.toHaveBeenCalled();
  });

  it('should authenticate user with valid Bearer token and populate req.user', () => {
    const payload = {
      userId: 'user-uuid-1234',
      email: 'authorized@example.com',
    };
    const token = generateAccessToken(payload);

    mockReq.headers = {
      authorization: `Bearer ${token}`,
    };

    authMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockReq.user).toEqual({
      userId: payload.userId,
      email: payload.email,
    });
    expect(nextFn).toHaveBeenCalled();
    expect(mockRes.status).not.toHaveBeenCalled();
  });
});
