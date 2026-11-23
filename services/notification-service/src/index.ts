import http from 'http';

import mongoose from 'mongoose';

import app, { notificationConsumer } from './app';
import { config } from './config';

const port = config.port;
const mongoUri = config.mongoUri;
const rabbitUrl = config.rabbitUrl;

const server = http.createServer(app);

async function bootstrap(): Promise<void> {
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

export { app, notificationConsumer };
export default app;
