import cors from 'cors';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';

import { swaggerSpec } from './config/swagger';
import eventRoutes from './routes/event.routes';

dotenv.config();

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Swagger OpenAPI documentation
app.use(['/api-docs', '/api/events/api-docs'], swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get(['/api-docs.json', '/api/events/api-docs.json'], (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    service: 'event-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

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
