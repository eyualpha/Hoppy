import { NextFunction, Request, Response } from 'express';

import { logger } from '../config/logger';

export function gatewayLoggingMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      requestId: req.headers['x-request-id'],
    };

    if (res.statusCode >= 500) {
      logger.error('Gateway request failed', logData);
    } else if (res.statusCode >= 400) {
      logger.warn('Gateway request client error', logData);
    } else {
      logger.info('Gateway request completed', logData);
    }
  });

  next();
}

