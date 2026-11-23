import {
  checkPrisma,
  createHealthRouter,
  createMetricsMiddleware,
  createMetricsRouter,
  requestContextMiddleware,
} from '@hoppy/shared';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';

import { prisma } from './config/database';
import { swaggerSpec } from './config/swagger';
import { isRabbitMQConnected } from './events/user.events';
import { errorMiddleware } from './middleware/error.middleware';
import { requestLoggingMiddleware } from './middleware/logging.middleware';
import userRoutes from './routes/user.routes';

const app = express();

// Security
app.use(helmet());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  }),
);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Correlation & Request Context
app.use(requestContextMiddleware);

// Observability & Metrics
app.use(createMetricsMiddleware('user-service'));
app.use(createMetricsRouter());

// Logging
app.use(requestLoggingMiddleware);

// Health and Readiness Probes (SRS NFR-OBS-002)
app.use(
  createHealthRouter({
    serviceName: 'user-service',
    checks: {
      database: checkPrisma(prisma),
      rabbitmq: () => isRabbitMQConnected(),
    },
  }),
);

// Swagger documentation (Direct & Proxied via Gateway)
app.use(['/api-docs', '/api/users/api-docs'], swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get(['/api-docs.json', '/api/users/api-docs.json'], (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// Routes
app.use('/api/users', userRoutes);
app.use('/', userRoutes);

// Error handling (must be last)
app.use(errorMiddleware);

export default app;
