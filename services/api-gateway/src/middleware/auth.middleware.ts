import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

import { config } from '../config';
import { logger } from '../config/logger';

const PUBLIC_PATHS = ['/api/users/register', '/api/users/login', '/health', '/api-docs'];

export function gatewayAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const isPublic = PUBLIC_PATHS.some((path) => req.path.startsWith(path));
  if (isPublic || req.method === 'OPTIONS') {
    next();
    return;
  }

  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      message: 'Access token required',
    });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    jwt.verify(token, config.jwt.accessSecret);
    next();
  } catch (error) {
    logger.warn('Gateway JWT validation failed', {
      path: req.path,
      error: (error as Error).message,
    });
    res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
    });
  }
}
