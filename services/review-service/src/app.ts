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
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';

import { swaggerSpec } from './config/swagger';
import { reviewEventPublisher } from './events/review-publisher';
import { errorMiddleware } from './middleware/error.middleware';
import reviewRoutes from './routes/review.routes';

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

// ── Correlation & Request Context ──
app.use(requestContextMiddleware);

// ── Observability & Metrics ──
app.use(createMetricsMiddleware('review-service'));
app.use(createMetricsRouter());

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

// ── OpenAPI / Swagger Documentation ──
app.use('/api/reviews/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api/reviews/api-docs.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.status(200).send(swaggerSpec);
});

// Expose also at root /api-docs and /api-docs.json for direct access
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api-docs.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.status(200).send(swaggerSpec);
});

// ── Health and Readiness Probes (SRS NFR-OBS-002) ──
app.use(
  createHealthRouter({
    serviceName: 'review-service',
    checks: {
      database: checkMongoose(mongoose),
      rabbitmq: () => reviewEventPublisher.isConnected(),
    },
    livenessExtra: () => ({
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    }),
  }),
);

// ── Reviews & Statistical Aggregation API ──
app.use('/api/reviews', reviewRoutes);

// ── Centralized Error Handling Middleware ──
app.use(errorMiddleware);

export default app;
