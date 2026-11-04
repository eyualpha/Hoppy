import { PrismaClient } from '@prisma/client';

import { logger } from './logger';

export const prisma = new PrismaClient({
  log:
    process.env.NODE_ENV === 'development'
      ? [
          { emit: 'event', level: 'query' },
          { emit: 'stdout', level: 'info' },
          { emit: 'stdout', level: 'warn' },
          { emit: 'stdout', level: 'error' },
        ]
      : [{ emit: 'stdout', level: 'error' }],
});

/**
 * Establishes connection to the PostgreSQL database via Prisma Client.
 */
export async function connectDatabase(): Promise<void> {
  try {
    await prisma.$connect();
    logger.info('Connected to PostgreSQL database via Prisma');
  } catch (error) {
    logger.error('Failed to connect to PostgreSQL database', {
      error: (error as Error).message,
    });
    throw error;
  }
}

/**
 * Gracefully disconnects Prisma Client from the PostgreSQL database.
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
    logger.info('Disconnected from PostgreSQL database');
  } catch (error) {
    logger.warn('Error disconnecting from PostgreSQL database', {
      error: (error as Error).message,
    });
  }
}

