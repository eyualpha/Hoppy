import { ErrorRequestHandler } from 'express';
import { Error as MongooseError } from 'mongoose';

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

  if (error instanceof MongooseError.CastError) {
    res.status(400).json({
      success: false,
      message: 'Invalid ID format',
      code: 'INVALID_ID',
    });
    return;
  }

  if (error instanceof MongooseError.ValidationError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: Object.values(error.errors).map((e) => ({ path: e.path, message: e.message })),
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

  logger.error('Unhandled error in notification service', {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  res.status(500).json({
    success: false,
    message: error instanceof Error ? error.message : 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
};
