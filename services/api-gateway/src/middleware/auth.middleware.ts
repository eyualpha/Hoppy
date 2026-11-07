import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';

import { config } from '../config';
import { logger } from '../config/logger';
import { proxyRoutes } from '../config/proxy.config';

const PUBLIC_PATHS = [
  '/api/users/register',
  '/api/users/login',
  '/api/users/api-docs',
  '/api/users/api-docs.json',
  '/api/hobbies',
  '/api/categories',
  '/health',
  '/api-docs',
  '/api-docs.json',
];

/**
 * Gateway-level JWT validation and identity extraction middleware.
 * Verifies access tokens using HS256, attaches verified `x-user-id` for downstream services,
 * and passes the raw Authorization header intact.
 */
export function gatewayAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const currentPath = req.path || req.url || '';

  // If the path does not belong to any known service proxy prefix or public gateway path,
  // pass through to allow the 404 handler to catch unknown routes.
  const isKnownService = proxyRoutes.some((route) => currentPath.startsWith(route.path));
  const isPublic = PUBLIC_PATHS.some((path) => currentPath.startsWith(path));

  if (!isKnownService && !isPublic) {
    next();
    return;
  }

  // Allow public paths and preflight CORS requests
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

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Access token required',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret, {
      algorithms: ['HS256'],
    }) as JwtPayload & { userId?: string; sub?: string };

    const authenticatedUserId = decoded.userId || decoded.sub;
    if (authenticatedUserId) {
      req.headers['x-user-id'] = authenticatedUserId;
    }

    next();
  } catch (error) {
    logger.warn('Gateway JWT validation failed', {
      path: currentPath,
      error: (error as Error).message,
    });
    res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
    });
  }
}
