import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

import { logger } from '../config/logger';
import { AppError } from '../services/app-error';

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.errorCode,
      details: err.details,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  // Handle MongoDB / Mongoose unique index duplicate key error (code 11000)
  const maybeMongoError = err as { code?: number; name?: string; message?: string };
  if (maybeMongoError?.code === 11000 || maybeMongoError?.name === 'MongoServerError') {
    res.status(409).json({
      success: false,
      message: 'User has already reviewed this target',
      code: 'DUPLICATE_REVIEW',
    });
    return;
  }

  logger.error('Unhandled server error', {
    error: err instanceof Error ? err.stack || err.message : String(err),
  });

  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
}
