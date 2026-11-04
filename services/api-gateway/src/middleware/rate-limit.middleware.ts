import rateLimit from 'express-rate-limit';

import { config } from '../config';
import { RedisRateLimitStore } from '../config/redis';

/**
 * Global rate limiter: Enforces SRS REQ-GW-002 & §6.3:
 * 100 requests per 60-second window per IP backed by Redis counters (`rl:ip:{ipAddress}`).
 * Exceeding limits triggers HTTP 429 Too Many Requests.
 */
export const globalRateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore('rl:ip:', config.rateLimit.windowMs),
  statusCode: 429,
  message: {
    success: false,
    message: 'Too many requests. Please try again later.',
  },
  keyGenerator: (req) => {
    return (req.headers['x-forwarded-for'] as string) || req.ip || 'unknown';
  },
});

/**
 * Separately configurable rate limiter for authentication endpoints (login/register):
 * Throttles brute force authentication attempts per IP.
 */
export const authRateLimiter = rateLimit({
  windowMs: config.rateLimit.authWindowMs,
  max: config.rateLimit.authMax,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisRateLimitStore('rl:auth:', config.rateLimit.authWindowMs),
  statusCode: 429,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
  },
  keyGenerator: (req) => {
    return (req.headers['x-forwarded-for'] as string) || req.ip || 'unknown';
  },
});
