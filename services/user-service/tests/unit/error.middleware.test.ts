import { Request, Response } from 'express';

import { logger } from '../../src/config/logger';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { AppError } from '../../src/services/user.service';

jest.mock('../../src/config/logger', () => ({
  logger: {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
  },
}));

describe('errorMiddleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let nextFn: jest.Mock;
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    jest.clearAllMocks();
    mockReq = {};
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFn = jest.fn();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('should handle AppError with correct status code and message', () => {
    const error = new AppError('User not found', 404);

    errorMiddleware(error, mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(404);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'User not found',
    });
  });

  it('should handle Prisma P2002 unique constraint conflict error with 409 status', () => {
    const prismaError = new Error('Unique constraint failed') as Error & {
      code: string;
      meta: Record<string, unknown>;
    };
    prismaError.name = 'PrismaClientKnownRequestError';
    prismaError.code = 'P2002';
    prismaError.meta = { target: ['email'] };

    errorMiddleware(prismaError, mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(409);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'A record with this value already exists',
      field: ['email'],
    });
  });

  it('should handle Prisma P2025 record not found error with 404 status', () => {
    const prismaError = new Error('Record not found') as Error & { code: string };
    prismaError.name = 'PrismaClientKnownRequestError';
    prismaError.code = 'P2025';

    errorMiddleware(prismaError, mockReq as Request, mockRes as Response, nextFn);

    expect(mockRes.status).toHaveBeenCalledWith(404);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Record not found',
    });
  });

  it('should return sanitized 500 error in production environment without leaking internals', () => {
    process.env.NODE_ENV = 'production';
    const unexpectedError = new Error('Secret database connection string leaked');

    errorMiddleware(unexpectedError, mockReq as Request, mockRes as Response, nextFn);

    expect(logger.error).toHaveBeenCalled();
    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Internal server error',
    });
  });

  it('should return descriptive 500 error and stack trace in non-production environment', () => {
    process.env.NODE_ENV = 'development';
    const unexpectedError = new Error('Something went wrong locally');

    errorMiddleware(unexpectedError, mockReq as Request, mockRes as Response, nextFn);

    expect(logger.error).toHaveBeenCalled();
    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: false,
      message: 'Something went wrong locally',
      stack: unexpectedError.stack,
    });
  });
});

