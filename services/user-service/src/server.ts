import './tracing';

import app from './app';
import { config } from './config';
import { connectDatabase, disconnectDatabase } from './config/database';
import { logger } from './config/logger';
import { closeRabbitMQ, connectToRabbitMQ } from './events/user.events';
import { shutdownTracing } from './tracing';
import { handleGracefulShutdown } from './utils/shutdown';

async function main(): Promise<void> {
  // Connect to database lifecycle
  await connectDatabase();

  // Connect to RabbitMQ (non-blocking with internal retries)
  connectToRabbitMQ().catch((err) => {
    logger.warn('Initial RabbitMQ connection failed, will retry', {
      error: err.message,
    });
  });

  const server = app.listen(config.port, () => {
    logger.info(`User Service running on port ${config.port}`);
    logger.info(`Swagger docs: http://localhost:${config.port}/api-docs`);
    logger.info(`Environment: ${config.env}`);
  });

  const shutdown = async (signal: string) => {
    await handleGracefulShutdown(signal, server, {
      closeRabbitMQ,
      disconnectDatabase,
    });
    await shutdownTracing();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error) => {
  logger.error('Failed to start User Service', { error });
  process.exit(1);
});
