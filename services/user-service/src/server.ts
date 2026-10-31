import app from './app';
import { config } from './config';
import { logger } from './config/logger';
import { closeRabbitMQ, connectToRabbitMQ } from './events/user.events';

async function main(): Promise<void> {
  // Connect to RabbitMQ (non-blocking)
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
      await closeRabbitMQ();
      logger.info('User Service server closed');
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Could not close connections in time, forcing shutdown');
      process.exit(1);
    }, 10000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  logger.error('Failed to start User Service', { error });
  process.exit(1);
});
