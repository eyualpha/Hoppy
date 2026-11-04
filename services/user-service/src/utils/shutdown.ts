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
      try {
        await cleanupTasks.closeRabbitMQ();
        await cleanupTasks.disconnectDatabase();
        logger.info('User Service server closed gracefully');
        exitFn(0);
        resolve();
      } catch (err) {
        logger.error('Error during graceful shutdown', { error: (err as Error).message });
        exitFn(1);
        resolve();
      }
    });
  });
}

