import http from 'http';

import mongoose from 'mongoose';

import app from './app';
import { config } from './config';
import { reviewEventPublisher } from './events/review-publisher';

const port = config.port;
const mongoUri = config.mongoUri;
const rabbitUrl = config.rabbitUrl;

const server = http.createServer(app);

async function bootstrap(): Promise<void> {
  try {
    await mongoose.connect(mongoUri);
    // eslint-disable-next-line no-console
    console.log('[Review-Service] Connected to MongoDB');
  } catch (mongoError) {
    // eslint-disable-next-line no-console
    console.warn('[Review-Service] MongoDB connection warning:', mongoError);
  }

  try {
    await reviewEventPublisher.connect(rabbitUrl);
    // eslint-disable-next-line no-console
    console.log('[Review-Service] RabbitMQ publisher connected and outbox dispatcher active');
  } catch (rabbitError) {
    // eslint-disable-next-line no-console
    console.warn('[Review-Service] RabbitMQ publisher connection warning:', rabbitError);
  }

  if (process.env.NODE_ENV !== 'test') {
    server.listen(port, () => {
      // eslint-disable-next-line no-console
      console.log(`[Review-Service] Running on port ${port}`);
    });
  }
}

if (process.env.NODE_ENV !== 'test') {
  void bootstrap();
}

export async function shutdown(): Promise<void> {
  await reviewEventPublisher.close();
  await mongoose.disconnect();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

export { app, reviewEventPublisher };
export default app;
