import { RabbitMQEventPublisher } from '@hoppy/shared';

import { config } from '../config';
import { logger } from '../config/logger';
import { UserRepository } from '../repositories/user.repository';

import { OutboxDispatcher } from './outbox-dispatcher';

const publisher = new RabbitMQEventPublisher(logger);
const outboxDispatcher = new OutboxDispatcher(new UserRepository(), publisher);

export async function connectToRabbitMQ(): Promise<void> {
  outboxDispatcher.start();
  try {
    await publisher.connect(config.rabbitmq.url);
  } catch (error) {
    logger.warn('Initial RabbitMQ connection failed; publisher will retry', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export function isRabbitMQConnected(): boolean {
  return publisher.isConnected();
}

export async function closeRabbitMQ(): Promise<void> {
  let closeError: unknown;
  try {
    await outboxDispatcher.stop();
  } catch (error) {
    closeError = error;
  }
  try {
    await publisher.close();
  } catch (error) {
    closeError ??= error;
  }
  if (closeError) {
    throw closeError;
  }
  logger.info('RabbitMQ publisher and outbox dispatcher closed');
}
