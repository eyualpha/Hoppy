import { logger } from '../config/logger';

export interface ClosableServer {
  close(callback: (err?: Error) => void): void;
}

export interface GatewayCleanupTasks {
  closeRedis: () => Promise<void>;
}

/**
 * Handles graceful shutdown for the API Gateway upon termination signals (SIGTERM, SIGINT).
 * Closes the HTTP server and releases Redis connections.
 */
export async function handleGatewayShutdown(
  signal: string,
  server: ClosableServer,
  cleanupTasks: GatewayCleanupTasks,
  exitFn: (code: number) => void = process.exit,
): Promise<void> {
  logger.info(`Received ${signal}. Shutting down API Gateway gracefully...`);

  return new Promise<void>((resolve) => {
    server.close(async () => {
      try {
        await cleanupTasks.closeRedis();
        logger.info('API Gateway server closed gracefully');
        exitFn(0);
        resolve();
      } catch (err) {
        logger.error('Error during API Gateway graceful shutdown', {
          error: (err as Error).message,
        });
        exitFn(1);
        resolve();
      }
    });
  });
}
