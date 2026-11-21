import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import {
  createProxyMiddleware,
  fixRequestBody,
  Options as ProxyOptions,
} from 'http-proxy-middleware';

import { config } from './config';
import { logger } from './config/logger';
import { proxyRoutes } from './config/proxy.config';
import { gatewayAuthMiddleware } from './middleware/auth.middleware';
import { gatewayErrorMiddleware } from './middleware/error.middleware';
import { gatewayLoggingMiddleware } from './middleware/logging.middleware';
import { authRateLimiter, globalRateLimiter } from './middleware/rate-limit.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';

const app = express();

// ── Security Headers & CORS ──
app.use(helmet());
app.use(
  cors({
    origin: config.cors.origin,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-ID',
      'X-Correlation-ID',
      'traceparent',
    ],
    credentials: true,
  }),
);

// ── Request Correlation & Identity Sanitization ──
app.use(requestIdMiddleware);

// ── Body Parsing ──
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ── Observability & Logging ──
app.use(gatewayLoggingMiddleware);

// ── Rate Limiting (Redis-backed 60-second window counters per SRS §6.3) ──
app.use(globalRateLimiter);
app.use('/api/users/login', authRateLimiter);
app.use('/api/users/register', authRateLimiter);

// ── Gateway Health Check ──
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    service: 'api-gateway',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ── Edge Authentication & Token Validation ──
app.use(gatewayAuthMiddleware);

// ── Microservice Proxy Routes ──
for (const route of proxyRoutes) {
  const proxyOptions: ProxyOptions = {
    target: route.target,
    changeOrigin: true,
    pathFilter: route.path,
    pathRewrite: route.pathRewrite,
    on: {
      proxyReq: (proxyReq, req) => {
        if (!proxyReq.headersSent) {
          // Forward correlation and request IDs
          const correlationId = (req as express.Request).headers['x-correlation-id'];
          if (correlationId) {
            proxyReq.setHeader('x-correlation-id', correlationId as string);
            proxyReq.setHeader('x-request-id', correlationId as string);
          }

          // Forward traceparent
          const traceparent = (req as express.Request).headers['traceparent'];
          if (traceparent) {
            proxyReq.setHeader('traceparent', traceparent as string);
          }

          // Forward verified user ID if authenticated; ensure unauthenticated has no x-user-id
          const userId = (req as express.Request).headers['x-user-id'];
          if (userId) {
            proxyReq.setHeader('x-user-id', userId as string);
          } else if (typeof proxyReq.removeHeader === 'function') {
            proxyReq.removeHeader('x-user-id');
          }
        }

        // Fix and restream parsed JSON request body
        fixRequestBody(proxyReq, req);
      },
      error: (err, _req, res) => {
        logger.error(`Proxy error for ${route.path}`, {
          target: route.target,
          error: err.message,
        });

        // 502 Bad Gateway when upstream microservice is unavailable
        if (!(res as express.Response).headersSent) {
          (res as express.Response).status(502).json({
            success: false,
            message: 'Bad gateway — upstream service unavailable',
          });
        }
      },
    },
  };

  logger.info(`Proxy route configured: ${route.path} -> ${route.target}`);
  app.use(createProxyMiddleware(proxyOptions));
}

// ── 404 Fallback for Unknown Routes ──
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});

// ── Centralized Gateway Error Handling ──
app.use(gatewayErrorMiddleware);

export default app;
