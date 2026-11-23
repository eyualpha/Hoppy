import './tracing';

import app from './app';
import { config } from './config';
import { logger } from './config/logger';
import { closeRedis } from './config/redis';
import { shutdownTracing } from './tracing';
import { handleGatewayShutdown } from './utils/shutdown';

const server = app.listen(config.port, () => {
  logger.info(`API Gateway running on port ${config.port}`);
  logger.info(`Environment: ${config.env}`);
});

const shutdown = async (signal: string) => {
  await handleGatewayShutdown(signal, server, {
    closeRedis,
  });
  await shutdownTracing();
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
