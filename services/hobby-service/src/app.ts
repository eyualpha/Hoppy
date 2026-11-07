import cors from 'cors';
import express from 'express';
import helmet from 'helmet';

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

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    service: 'hobby-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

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
