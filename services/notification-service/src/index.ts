import http from 'http';

import cors from 'cors';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';

import { NotificationConsumer } from './consumers/notification.consumer';
import { Notification } from './models/Notification';

dotenv.config();

const app = express();
const port = parseInt(process.env.PORT || '4004', 10);
const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hoppy_notifications';
const rabbitUrl = process.env.RABBITMQ_URL || 'amqp://localhost:5672';

app.use(helmet());
app.use(cors());
app.use(express.json());

export const notificationConsumer = new NotificationConsumer();

// Health check endpoint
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

// Retrieve user's paginated notifications (REQ-NOTIF-003)
app.get('/api/notifications', async (req: Request, res: Response) => {
  const userId = (req.headers['x-user-id'] as string) || (req.query.userId as string);
  if (!userId) {
    res.status(401).json({ success: false, message: 'User identification required' });
    return;
  }

  const page = parseInt((req.query.page as string) || '1', 10);
  const limit = parseInt((req.query.limit as string) || '20', 10);
  const skip = (page - 1) * limit;

  try {
    const [notifications, total] = await Promise.all([
      Notification.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Notification.countDocuments({ userId }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        notifications,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : 'Failed to retrieve notifications',
    });
  }
});

// Mark single notification as read
app.patch('/api/notifications/:id/read', async (req: Request, res: Response) => {
  const userId = req.headers['x-user-id'] as string;
  try {
    const filter: Record<string, unknown> = { _id: req.params.id };
    if (userId) filter.userId = userId;

    const updated = await Notification.findOneAndUpdate(
      filter,
      { $set: { isRead: true } },
      { new: true },
    );

    if (!updated) {
      res.status(404).json({ success: false, message: 'Notification not found' });
      return;
    }

    res.status(200).json({ success: true, data: { notification: updated } });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : 'Failed to update notification',
    });
  }
});

// Batch mark all as read for user
app.patch('/api/notifications/read-all', async (req: Request, res: Response) => {
  const userId = req.headers['x-user-id'] as string;
  if (!userId) {
    res.status(401).json({ success: false, message: 'User identification required' });
    return;
  }

  try {
    const result = await Notification.updateMany(
      { userId, isRead: false },
      { $set: { isRead: true } },
    );
    res.status(200).json({ success: true, data: { modifiedCount: result.modifiedCount } });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : 'Failed to update notifications',
    });
  }
});

// Internal Ops Replay Endpoint for Dead Lettered Messages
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

const server = http.createServer(app);

async function bootstrap() {
  try {
    await mongoose.connect(mongoUri);
    // eslint-disable-next-line no-console
    console.log('[Notification-Service] Connected to MongoDB');
  } catch (mongoError) {
    // eslint-disable-next-line no-console
    console.warn('[Notification-Service] MongoDB connection warning:', mongoError);
  }

  try {
    await notificationConsumer.connect(rabbitUrl);
    // eslint-disable-next-line no-console
    console.log('[Notification-Service] RabbitMQ consumer connected and listening');
  } catch (rabbitError) {
    // eslint-disable-next-line no-console
    console.warn('[Notification-Service] RabbitMQ consumer connection warning:', rabbitError);
  }

  if (process.env.NODE_ENV !== 'test') {
    server.listen(port, () => {
      // eslint-disable-next-line no-console
      console.log(`[Notification-Service] Running on port ${port}`);
    });
  }
}

if (process.env.NODE_ENV !== 'test') {
  void bootstrap();
}

export async function shutdown(): Promise<void> {
  await notificationConsumer.close();
  await mongoose.disconnect();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

export default app;
