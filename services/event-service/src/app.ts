import cors from 'cors';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

import eventRoutes from './routes/event.routes';

dotenv.config();

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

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
