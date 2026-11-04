import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';
import { AppError } from '../services/user.service';

export function errorMiddleware(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Handle known operational application errors
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  // Handle Prisma known request errors (e.g., unique constraint violation P2002)
  if (
    err.name === 'PrismaClientKnownRequestError' ||
    err.constructor.name === 'PrismaClientKnownRequestError'
  ) {
    const prismaError = err as Error & { code: string; meta?: Record<string, unknown> };

    if (prismaError.code === 'P2002') {
      res.status(409).json({
        success: false,
        message: 'A record with this value already exists',
        field: prismaError.meta?.target,
      });
      return;
    }

    if (prismaError.code === 'P2025') {
      res.status(404).json({
        success: false,
        message: 'Record not found',
      });
      return;
    }
  }

  // Log unexpected errors with full stack trace for internal observability
  logger.error('Unhandled error occurred during request processing', {
    message: err.message,
    stack: err.stack,
    name: err.name,
  });

  // Production-safe response: Never leak internal error details or database internals in production
  const isProduction = process.env.NODE_ENV === 'production';
  res.status(500).json({
    success: false,
    message: isProduction ? 'Internal server error' : err.message,
    ...(!isProduction && { stack: err.stack }),
  });
}
