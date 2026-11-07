import mongoose from 'mongoose';

import app from './app';
import { config } from './config';
import { logger } from './config/logger';

async function start(): Promise<void> {
  await mongoose.connect(config.mongoUri);
  logger.info('Connected to MongoDB');

  const server = app.listen(config.port, () => {
    logger.info('Hobby Service running', { port: config.port });
  });

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}; shutting down`);
    server.close((serverError) => {
      mongoose.disconnect().then(
        () => {
          if (serverError) {
            logger.error('HTTP server shutdown failed', { error: serverError.message });
            process.exitCode = 1;
          }
          logger.info('Hobby Service shut down');
        },
        (databaseError: unknown) => {
          logger.error('MongoDB disconnect failed', {
            error: databaseError instanceof Error ? databaseError.message : String(databaseError),
          });
          process.exitCode = 1;
        },
      );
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

export { default } from './app';
