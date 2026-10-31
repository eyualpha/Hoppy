import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';

export function gatewayErrorMiddleware(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  logger.error('Gateway error', {
    message: err.message,
    stack: err.stack,
  });

  res.status(502).json({
    success: false,
    message: 'Bad gateway — upstream service unavailable',
  });
}

