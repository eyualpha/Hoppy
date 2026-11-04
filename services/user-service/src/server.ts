import app from './app';
import { config } from './config';
import { connectDatabase, disconnectDatabase } from './config/database';
import { logger } from './config/logger';
import { closeRabbitMQ, connectToRabbitMQ } from './events/user.events';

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
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await closeRabbitMQ();
        await disconnectDatabase();
        logger.info('User Service server closed gracefully');
        process.exit(0);
      } catch (err) {
        logger.error('Error during graceful shutdown', { error: (err as Error).message });
        process.exit(1);
      }
    });

    // Force shutdown after 10s if hanging
    setTimeout(() => {
      logger.error('Could not close connections in time, forcing shutdown');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  logger.error('Failed to start User Service', { error });
  process.exit(1);
});
