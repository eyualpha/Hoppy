import { createHealthRouter, createMetricsMiddleware, createMetricsRouter } from '@hoppy/shared';
import cors from 'cors';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import {
  createProxyMiddleware,
  fixRequestBody,
  Options as ProxyOptions,
} from 'http-proxy-middleware';

import { config } from './config';
import { logger } from './config/logger';
import { getProxyTarget, proxyRoutes } from './config/proxy.config';
import { isGatewayRedisReady } from './config/redis';
import { gatewayAuthMiddleware } from './middleware/auth.middleware';
import { gatewayErrorMiddleware } from './middleware/error.middleware';
import { gatewayLoggingMiddleware } from './middleware/logging.middleware';
import { authRateLimiter, globalRateLimiter } from './middleware/rate-limit.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';
import {
  gatewayRecommendationService,
  getCuratedRecommendations,
} from './services/recommendation-fallback.service';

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
app.use(createMetricsMiddleware('api-gateway'));
app.use(gatewayLoggingMiddleware);
app.use(createMetricsRouter());

// ── Rate Limiting (Redis-backed 60-second window counters per SRS §6.3) ──
app.use(globalRateLimiter);
app.use('/api/users/login', authRateLimiter);
app.use('/api/users/register', authRateLimiter);

// ── Gateway Health & Readiness Probes (SRS NFR-OBS-002) ──
app.use(
  createHealthRouter({
    serviceName: 'api-gateway',
    checks: {
      redis: isGatewayRedisReady,
    },
  }),
);

// ── Edge Authentication & Token Validation ──
app.use(gatewayAuthMiddleware);

// ── Graceful Degradation for Recommendations (SRS NFR-REL-003) ──
app.get(
  ['/api/recommendations/:userId', '/api/recommendations/:userId/hobbies'],
  async (req: Request, res: Response) => {
    const userId = req.params.userId;
    const headers: Record<string, string> = {};
    if (req.headers['x-correlation-id']) {
      headers['x-correlation-id'] = req.headers['x-correlation-id'] as string;
    }
    if (req.headers['x-request-id']) {
      headers['x-request-id'] = req.headers['x-request-id'] as string;
    }
    if (req.headers['traceparent']) {
      headers['traceparent'] = req.headers['traceparent'] as string;
    }
    if (req.headers['x-user-id']) {
      headers['x-user-id'] = req.headers['x-user-id'] as string;
    }
    if (req.headers['authorization']) {
      headers['authorization'] = req.headers['authorization'] as string;
    }
    const result = await gatewayRecommendationService.getRecommendations(userId, headers);
    res.status(200).json(result);
  },
);

// ── Microservice Proxy Routes ──
for (const route of proxyRoutes) {
  const proxyOptions: ProxyOptions = {
    target: route.target,
    router: () => getProxyTarget(route.path, route.target),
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
      error: (err, req, res) => {
        logger.error(`Proxy error for ${route.path}`, {
          target: route.target,
          error: err.message,
        });

        // Graceful degradation for recommendation routes when matching-service is unreachable (SRS NFR-REL-003)
        if (route.path === '/api/recommendations' && !(res as express.Response).headersSent) {
          const match = ((req as express.Request).url || '').match(
            /\/api\/recommendations\/([^/?#]+)/,
          );
          const userId = match
            ? decodeURIComponent(match[1])
            : ((req as express.Request).headers['x-user-id'] as string) || 'anonymous';
          (res as express.Response).status(200).json(getCuratedRecommendations(userId));
          return;
        }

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
