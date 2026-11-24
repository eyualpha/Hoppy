import { ErrorRequestHandler } from 'express';
import { Error as MongooseError } from 'mongoose';
import { ZodError } from 'zod';

import { logger } from '../config/logger';
import { AppError } from '../services/app-error';

export const errorMiddleware: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
      code: error.code,
      ...(error.details === undefined ? {} : { details: error.details }),
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Request validation failed',
      code: 'VALIDATION_ERROR',
      details: (error.issues || error.errors || []).map(({ path, message }) => ({
        path: path.join('.'),
        message,
      })),
    });
    return;
  }

  if (isDuplicateKeyError(error)) {
    res.status(409).json({
      success: false,
      message: 'A category or hobby with this name or slug already exists',
      code: 'DUPLICATE_CATALOG_VALUE',
    });
    return;
  }

  if (error instanceof MongooseError.ValidationError) {
    res.status(400).json({
      success: false,
      message: 'Request validation failed',
      code: 'VALIDATION_ERROR',
      details: Object.values(error.errors || {}).map(({ path, message }) => ({ path, message })),
    });
    return;
  }

  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({
      success: false,
      message: 'Request body must be valid JSON',
      code: 'INVALID_JSON',
    });
    return;
  }

  logger.error('Unhandled request error', {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
};

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
