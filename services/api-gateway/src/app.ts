import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createProxyMiddleware, Options as ProxyOptions } from 'http-proxy-middleware';

import { config } from './config';
import { logger } from './config/logger';
import { proxyRoutes } from './config/proxy.config';
import { gatewayAuthMiddleware } from './middleware/auth.middleware';
import { gatewayErrorMiddleware } from './middleware/error.middleware';
import { gatewayLoggingMiddleware } from './middleware/logging.middleware';
import { authRateLimiter, globalRateLimiter } from './middleware/rate-limit.middleware';
import { requestIdMiddleware } from './middleware/request-id.middleware';

const app = express();

// Security
app.use(helmet());
app.use(
  cors({
    origin: config.cors.origin,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    credentials: true,
  }),
);

// Request ID
app.use(requestIdMiddleware);

// Logging
app.use(gatewayLoggingMiddleware);

// Rate limiting
app.use(globalRateLimiter);
app.use('/api/users/login', authRateLimiter);
app.use('/api/users/register', authRateLimiter);

// Gateway health check
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    service: 'api-gateway',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// JWT validation
app.use(gatewayAuthMiddleware);

// Proxy routes
for (const route of proxyRoutes) {
  const proxyOptions: ProxyOptions = {
    target: route.target,
    changeOrigin: true,
    pathRewrite: route.pathRewrite,
    on: {
      proxyReq: (proxyReq, req) => {
        const requestId = (req as express.Request).headers['x-request-id'];
        if (requestId) {
          proxyReq.setHeader('X-Request-ID', requestId as string);
        }
      },
      error: (err, _req, res) => {
        logger.error(`Proxy error for ${route.path}`, {
          target: route.target,
          error: err.message,
        });
        (res as express.Response).status(502).json({
          success: false,
          message: `Service unavailable: ${route.path}`,
        });
      },
    },
  };

  logger.info(`Proxy route configured: ${route.path} -> ${route.target}`);
  app.use(route.path, createProxyMiddleware(proxyOptions));
}

// 404 fallback
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
});

// Error handling
app.use(gatewayErrorMiddleware);

export default app;

