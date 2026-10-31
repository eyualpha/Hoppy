import amqplib, { Channel, ChannelModel } from 'amqplib';

import { config } from '../config';
import { logger } from '../config/logger';

const EXCHANGE_NAME = 'user-events';

let connection: ChannelModel | null = null;
let channel: Channel | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;

export async function connectToRabbitMQ(): Promise<void> {
  try {
    const conn = await amqplib.connect(config.rabbitmq.url);
    const ch = await conn.createChannel();

    await ch.assertExchange(EXCHANGE_NAME, 'topic', { durable: true });

    connection = conn;
    channel = ch;

    logger.info('Connected to RabbitMQ');

    conn.on('close', () => {
      logger.warn('RabbitMQ connection closed. Reconnecting in 5s...');
      channel = null;
      connection = null;
      if (!reconnectTimer) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connectToRabbitMQ().catch(() => {});
        }, 5000);
      }
    });

    conn.on('error', (err) => {
      logger.error('RabbitMQ connection error', { error: err.message });
    });
  } catch (error) {
    logger.error('Failed to connect to RabbitMQ', {
      error: (error as Error).message,
    });
    if (!reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectToRabbitMQ().catch(() => {});
      }, 5000);
    }
  }
}

export async function publishUserEvent(
  routingKey: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!channel) {
    logger.warn('RabbitMQ channel not available. Event not published.', { routingKey });
    return;
  }

  try {
    const message = JSON.stringify({
      event: routingKey,
      data,
      timestamp: new Date().toISOString(),
    });

    channel.publish(EXCHANGE_NAME, routingKey, Buffer.from(message), {
      persistent: true,
      contentType: 'application/json',
    });

    logger.debug(`Event published: ${routingKey}`, { data });
  } catch (error) {
    logger.error('Failed to publish event', {
      routingKey,
      error: (error as Error).message,
    });
  }
}

export async function closeRabbitMQ(): Promise<void> {
  try {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (channel) {
      await channel.close();
      channel = null;
    }
    if (connection) {
      await connection.close();
      connection = null;
    }
    logger.info('RabbitMQ connection closed');
  } catch (error) {
    logger.error('Error closing RabbitMQ', { error: (error as Error).message });
  }
}
