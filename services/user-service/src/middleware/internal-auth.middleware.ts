import { timingSafeEqual } from 'crypto';
import { NextFunction, Request, Response } from 'express';

import { config } from '../config';

export function internalAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const configuredKey = config.internalServiceKey;
  if (!configuredKey) {
    res.status(503).json({
      success: false,
      message: 'Internal validation is not configured',
      code: 'INTERNAL_VALIDATION_UNAVAILABLE',
    });
    return;
  }

  const providedKey =
    req.header('x-internal-service-key') ?? req.header('x-internal-api-key');
  if (!providedKey) {
    res.status(401).json({
      success: false,
      message: 'Internal service credential required',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  const expected = Buffer.from(configuredKey);
  const actual = Buffer.from(providedKey);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    res.status(403).json({
      success: false,
      message: 'Invalid internal service credential',
      code: 'FORBIDDEN',
    });
    return;
  }

  next();
}
