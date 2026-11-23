import {
  checkMongoose,
  createHealthRouter,
  createMetricsMiddleware,
  createMetricsRouter,
  requestContextMiddleware,
} from '@hoppy/shared';
import cors from 'cors';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';

import { swaggerSpec } from './config/swagger';
import { isHobbyRabbitMQConnected } from './consumers/review.consumer';
import { errorMiddleware } from './middleware/error.middleware';
import categoryRoutes from './routes/category.routes';
import hobbyRoutes from './routes/hobby.routes';

const app = express();

app.use(helmet());
app.use(
  cors({
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-ID',
      'X-Correlation-ID',
      'traceparent',
    ],
  }),
);
app.use(express.json({ limit: '1mb' }));

// Correlation & Request Context
app.use(requestContextMiddleware);

// Observability & Metrics
app.use(createMetricsMiddleware('hobby-service'));
app.use(createMetricsRouter());

// Swagger OpenAPI documentation
app.use(['/api-docs', '/api/hobbies/api-docs'], swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get(['/api-docs.json', '/api/hobbies/api-docs.json'], (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// Health and Readiness Probes (SRS NFR-OBS-002)
app.use(
  createHealthRouter({
    serviceName: 'hobby-service',
    checks: {
      database: checkMongoose(mongoose),
      rabbitmq: isHobbyRabbitMQConnected,
    },
  }),
);

app.use('/api/hobbies', hobbyRoutes);
app.use('/api/categories', categoryRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
    code: 'ROUTE_NOT_FOUND',
  });
});
app.use(errorMiddleware);

export default app;
