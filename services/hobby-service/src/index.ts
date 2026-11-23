import './tracing';

import mongoose from 'mongoose';

import app from './app';
import { config } from './config';
import { logger } from './config/logger';
import { HobbyReviewConsumer, setActiveHobbyConsumer } from './consumers/review.consumer';
import { shutdownTracing } from './tracing';

const hobbyReviewConsumer = new HobbyReviewConsumer();
setActiveHobbyConsumer(hobbyReviewConsumer);

async function start(): Promise<void> {
  await mongoose.connect(config.mongoUri);
  logger.info('Connected to MongoDB');

  try {
    await hobbyReviewConsumer.connect(config.rabbitmqUrl);
    logger.info('Connected to RabbitMQ for Hobby Service');
  } catch (rabbitError) {
    logger.warn('Initial RabbitMQ review consumer connection failed; will retry', {
      error: rabbitError instanceof Error ? rabbitError.message : String(rabbitError),
    });
  }

  const server = app.listen(config.port, () => {
    logger.info('Hobby Service running', { port: config.port });
  });

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}; shutting down`);
    server.close((serverError) => {
      hobbyReviewConsumer
        .close()
        .catch((consumerError) =>
          logger.warn('Error closing HobbyReviewConsumer', { error: consumerError }),
        )
        .finally(() => {
          mongoose.disconnect().then(
            async () => {
              await shutdownTracing();
              if (serverError) {
                logger.error('HTTP server shutdown failed', { error: serverError.message });
                process.exitCode = 1;
              }
              logger.info('Hobby Service shut down');
            },
            async (databaseError: unknown) => {
              await shutdownTracing();
              logger.error('MongoDB disconnect failed', {
                error:
                  databaseError instanceof Error ? databaseError.message : String(databaseError),
              });
              process.exitCode = 1;
            },
          );
        });
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

if (process.env.NODE_ENV !== 'test') {
  start().catch((error: unknown) => {
    logger.error('Failed to start Hobby Service', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exitCode = 1;
  });
}

export { app, hobbyReviewConsumer };
export default app;
