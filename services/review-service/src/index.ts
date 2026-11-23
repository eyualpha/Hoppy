import './tracing';

import http from 'http';

import mongoose from 'mongoose';

import app from './app';
import { config } from './config';
import { logger } from './config/logger';
import { reviewEventPublisher } from './events/review-publisher';
import { shutdownTracing } from './tracing';

const port = config.port;
const mongoUri = config.mongoUri;
const rabbitUrl = config.rabbitUrl;

const server = http.createServer(app);

async function bootstrap(): Promise<void> {
  try {
    await mongoose.connect(mongoUri);
    logger.info('Connected to MongoDB');
  } catch (mongoError) {
    logger.warn('MongoDB connection warning:', { error: mongoError });
  }

  try {
    await reviewEventPublisher.connect(rabbitUrl);
    logger.info('RabbitMQ publisher connected and outbox dispatcher active');
  } catch (rabbitError) {
    logger.warn('RabbitMQ publisher connection warning:', { error: rabbitError });
  }

  if (process.env.NODE_ENV !== 'test') {
    server.listen(port, () => {
      logger.info(`Running on port ${port}`);
    });
  }
}

if (process.env.NODE_ENV !== 'test') {
  void bootstrap();
}

export async function shutdown(): Promise<void> {
  await reviewEventPublisher.close();
  await mongoose.disconnect();
  await shutdownTracing();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

export { app, reviewEventPublisher };
export default app;
