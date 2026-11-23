import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';

import { config } from '../config';
import { logger } from '../config/logger';
import { proxyRoutes } from '../config/proxy.config';

const ALWAYS_PUBLIC_PATHS = [
  '/api/users/register',
  '/api/users/login',
  '/api/users/api-docs',
  '/api/users/api-docs.json',
  '/api/hobbies/api-docs',
  '/api/hobbies/api-docs.json',
  '/api/events/api-docs',
  '/api/events/api-docs.json',
  '/api/notifications/api-docs',
  '/api/notifications/api-docs.json',
  '/api/reviews/api-docs',
  '/api/reviews/api-docs.json',
  '/health',
  '/health/ready',
  '/ready',
  '/api-docs',
  '/api-docs.json',
];

/**
 * Checks if a request path and HTTP method qualify for guest browse access.
 * Guest browsing permits unauthenticated GET requests on public catalog and event discovery.
 * Mutations (POST, PUT, PATCH, DELETE) and personal routes (like /rsvps/me) require authentication.
 */
function isGuestBrowse(path: string, method: string): boolean {
  if (method !== 'GET') {
    return false;
  }

  // Hobbies and categories browsing is public
  if (path.startsWith('/api/hobbies') || path.startsWith('/api/categories')) {
    return true;
  }

  // Events browsing is public except for personal RSVP state
  if (path.startsWith('/api/events')) {
    if (path.endsWith('/rsvps/me') || path.endsWith('/rsvp')) {
      return false;
    }
    return true;
  }

  // Reviews browsing and statistical aggregation is public
  if (path.startsWith('/api/reviews')) {
    return true;
  }

  return false;
}

/**
 * Gateway-level JWT validation, identity extraction, and access control middleware.
 * - Allows public endpoints (register, login, health, docs) unconditionally.
 * - Allows guest browsing on GET for hobbies, categories, and events.
 * - Enforces authentication on mutations (POST, PUT, PATCH, DELETE) and user-specific endpoints.
 * - Attaches verified `x-user-id` to downstream headers for authenticated requests.
 */
export function gatewayAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const currentPath = (req.path || req.url || '').split('?')[0];

  // Allow preflight CORS requests
  if (req.method === 'OPTIONS') {
    next();
    return;
  }

  // If path is not a known service prefix or public path, pass through to 404 handler
  const isKnownService = proxyRoutes.some((route) => currentPath.startsWith(route.path));
  const isAlwaysPublic = ALWAYS_PUBLIC_PATHS.some((path) => currentPath.startsWith(path));
  const guestBrowse = isGuestBrowse(currentPath, req.method);

  if (!isKnownService && !isAlwaysPublic) {
    next();
    return;
  }

  // Unconditionally public paths bypass authentication
  if (isAlwaysPublic) {
    next();
    return;
  }

  const authHeader = req.headers.authorization;

  // Guest browse requests without token are allowed through
  if (guestBrowse && (!authHeader || !authHeader.startsWith('Bearer '))) {
    next();
    return;
  }

  // Mutations, protected paths, or guest browse requests with a Bearer token require validation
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
