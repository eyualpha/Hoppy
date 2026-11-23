import {
  checkPrisma,
  createHealthRouter,
  createMetricsMiddleware,
  createMetricsRouter,
  requestContextMiddleware,
} from '@hoppy/shared';
import cors from 'cors';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';

import { prisma } from './config/database';
import { swaggerSpec } from './config/swagger';
import { isEventRabbitMQConnected } from './events/event.publisher';
import eventRoutes from './routes/event.routes';

dotenv.config();

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Correlation & Request Context
app.use(requestContextMiddleware);

// Observability & Metrics
app.use(createMetricsMiddleware('event-service'));
app.use(createMetricsRouter());

// Swagger OpenAPI documentation
app.use(['/api-docs', '/api/events/api-docs'], swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get(['/api-docs.json', '/api/events/api-docs.json'], (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// Health and Readiness Probes (SRS NFR-OBS-002)
app.use(
  createHealthRouter({
    serviceName: 'event-service',
    checks: {
      database: checkPrisma(prisma),
      rabbitmq: isEventRabbitMQConnected,
    },
  }),
);

app.use(['/api/events', '/events'], eventRoutes);

app.use(
  (err: Error & { statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
    res.status(err.statusCode ?? 500).json({
      success: false,
      message: err.message,
    });
  },
);

export default app;
