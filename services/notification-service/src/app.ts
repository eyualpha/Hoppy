import cors from 'cors';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';

import { swaggerSpec } from './config/swagger';
import { NotificationConsumer } from './consumers/notification.consumer';
import { errorMiddleware } from './middleware/error.middleware';
import notificationRoutes from './routes/notification.routes';

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

export const notificationConsumer = new NotificationConsumer();

// ── OpenAPI / Swagger Documentation ──
app.use('/api/notifications/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api/notifications/api-docs.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.status(200).send(swaggerSpec);
});

// Also expose at /api-docs and /api-docs.json for direct access
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api-docs.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.status(200).send(swaggerSpec);
});

// ── Observability Health Probe ──
app.get('/health', (_req: Request, res: Response) => {
  const mongoConnected = mongoose.connection.readyState === 1;
  res.status(200).json({
    status: 'healthy',
    service: 'notification-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: mongoConnected ? 'connected' : 'disconnected',
  });
});

// ── Internal Ops Replay Endpoint for Dead Lettered Messages ──
app.post('/internal/replay-dlq', async (req: Request, res: Response) => {
  try {
    const fromQueue = (req.body.fromQueue as string) || 'dead_letter_q';
    const targetQueue = (req.body.targetQueue as string) || 'notification_events_q';
    const maxMessages = req.body.maxMessages ? parseInt(req.body.maxMessages as string, 10) : 100;

    const result = await notificationConsumer.replayDeadLetters({
      fromQueue,
      targetQueue,
      maxMessages,
    });

    res.status(200).json({
      success: true,
      message: `Replayed ${result.replayedCount} messages from ${fromQueue} to ${targetQueue}`,
      data: result,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : 'Replay operation failed',
    });
  }
});

// ── In-App Notifications API ──
app.use('/api/notifications', notificationRoutes);

// ── Centralized Error Handling Middleware ──
app.use(errorMiddleware);

export default app;
