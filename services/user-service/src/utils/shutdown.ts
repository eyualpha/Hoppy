import { logger } from '../config/logger';

export interface ClosableServer {
  close(callback: (err?: Error) => void): void;
}

export interface ShutdownCleanupTasks {
  closeRabbitMQ: () => Promise<void>;
  disconnectDatabase: () => Promise<void>;
}

/**
 * Handles graceful shutdown upon receiving termination signals (SIGTERM, SIGINT).
 * Closes the HTTP server, disposes message broker connections, and disconnects Prisma.
 */
export async function handleGracefulShutdown(
  signal: string,
  server: ClosableServer,
  cleanupTasks: ShutdownCleanupTasks,
  exitFn: (code: number) => void = process.exit,
): Promise<void> {
  logger.info(`Received ${signal}. Shutting down gracefully...`);

  return new Promise<void>((resolve) => {
    server.close(async () => {
      let cleanupFailed = false;
      for (const cleanup of [
        cleanupTasks.closeRabbitMQ,
        cleanupTasks.disconnectDatabase,
      ]) {
        try {
          await cleanup();
        } catch (err) {
          cleanupFailed = true;
          logger.error('Error during graceful shutdown', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      if (cleanupFailed) {
        exitFn(1);
      } else {
        logger.info('User Service server closed gracefully');
        exitFn(0);
      }
      resolve();
    });
  });
}
