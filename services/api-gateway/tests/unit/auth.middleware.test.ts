import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';

import { config } from '../../src/config';
import { gatewayAuthMiddleware } from '../../src/middleware/auth.middleware';

interface MockRequest {
  path: string;
  url: string;
  method: string;
  headers: Record<string, string | undefined>;
}

interface MockResponse {
  status: jest.Mock;
  json: jest.Mock;
}

describe('gatewayAuthMiddleware', () => {
  let mockReq: MockRequest;
  let mockRes: MockResponse;
  let nextFn: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockReq = {
      path: '/api/users/profile',
      url: '/api/users/profile',
      method: 'GET',
      headers: {},
    };
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFn = jest.fn();
  });

  const runMiddleware = (): void => {
    gatewayAuthMiddleware(mockReq as unknown as Request, mockRes as unknown as Response, nextFn);
  };

  describe('Public paths and unknown paths bypass', () => {
    it.each([
      ['/api/users/register', 'POST'],
      ['/api/users/login', 'POST'],
      ['/api/users/api-docs', 'GET'],
      ['/api/users/api-docs.json', 'GET'],
      ['/api/hobbies', 'GET'],
      ['/api/hobbies/507f1f77bcf86cd799439011', 'GET'],
      ['/api/categories', 'GET'],
      ['/health', 'GET'],
      ['/api-docs', 'GET'],
      ['/api-docs.json', 'GET'],
    ])('should allow public path %s without authentication', (path, method) => {
      mockReq.path = path;
      mockReq.url = path;
      mockReq.method = method;

      runMiddleware();

      expect(nextFn).toHaveBeenCalled();
      expect(mockRes.status).not.toHaveBeenCalled();
    });

    it('should bypass unknown non-service paths to allow 404 handler to handle them', () => {
      mockReq.path = '/api/nonexistent-route';
      mockReq.url = '/api/nonexistent-route';
      mockReq.method = 'GET';

      runMiddleware();

      expect(nextFn).toHaveBeenCalled();
      expect(mockRes.status).not.toHaveBeenCalled();
    });

    it('should bypass OPTIONS preflight requests for CORS', () => {
      mockReq.path = '/api/users/profile';
      mockReq.url = '/api/users/profile';
      mockReq.method = 'OPTIONS';

      runMiddleware();

      expect(nextFn).toHaveBeenCalled();
      expect(mockRes.status).not.toHaveBeenCalled();
    });
  });

  describe('Protected paths authentication', () => {
    it('should reject request when Authorization header is missing', () => {
      mockReq.headers = {};

      runMiddleware();

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Access token required',
      });
      expect(nextFn).not.toHaveBeenCalled();
    });

    it('should reject request when Authorization header is not Bearer', () => {
      mockReq.headers = { authorization: 'Basic 12345' };

      runMiddleware();

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Access token required',
      });
      expect(nextFn).not.toHaveBeenCalled();
    });

    it('should reject request when Bearer token is empty', () => {
      mockReq.headers = { authorization: 'Bearer   ' };

      runMiddleware();

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Access token required',
      });
      expect(nextFn).not.toHaveBeenCalled();
    });

    it('should reject request when token is invalid or forged', () => {
      mockReq.headers = { authorization: 'Bearer forged.invalid.token' };

      runMiddleware();

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Invalid or expired token',
      });
      expect(nextFn).not.toHaveBeenCalled();
    });

    it('should reject request when token is expired', () => {
      const expiredToken = jwt.sign(
        { userId: 'user-uuid-1234', email: 'user@example.com' },
        config.jwt.accessSecret,
        { expiresIn: -10, algorithm: 'HS256' },
      );

      mockReq.headers = { authorization: `Bearer ${expiredToken}` };

      runMiddleware();

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Invalid or expired token',
      });
      expect(nextFn).not.toHaveBeenCalled();
    });

    it('should accept valid token and attach authenticated x-user-id to headers for upstream microservices', () => {
      const validToken = jwt.sign(
        { userId: 'user-uuid-1234', email: 'user@example.com' },
        config.jwt.accessSecret,
        { expiresIn: '15m', algorithm: 'HS256' },
      );

      mockReq.headers = { authorization: `Bearer ${validToken}` };

      runMiddleware();

      expect(mockReq.headers['x-user-id']).toBe('user-uuid-1234');
      expect(nextFn).toHaveBeenCalled();
      expect(mockRes.status).not.toHaveBeenCalled();
    });
  });
});
