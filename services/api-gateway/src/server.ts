import app from './app';
import { config } from './config';
import { logger } from './config/logger';

const server = app.listen(config.port, () => {
  logger.info(`API Gateway running on port ${config.port}`);
  logger.info(`Environment: ${config.env}`);
});

const shutdown = (signal: string) => {
  logger.info(`Received ${signal}. Shutting down API Gateway...`);
  server.close(() => {
    logger.info('API Gateway closed');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

