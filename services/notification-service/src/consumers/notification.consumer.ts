import { ConsumerLogger, RabbitMQConsumer, RabbitMQConsumerOptions } from '@hoppy/shared';
import { ConsumeMessage } from 'amqplib';

import { Notification } from '../models/Notification';

export interface NotificationConsumerConfig {
  queueName?: string;
  exchange?: string;
  dlxExchange?: string;
  dlqName?: string;
  secondaryDlqName?: string;
  maxRetries?: number;
  retryDelayMs?: number;
  prefetch?: number;
  logger?: ConsumerLogger;
}

const defaultLogger: ConsumerLogger = {
  // eslint-disable-next-line no-console
  info: (msg, ctx) => console.log(`[NotificationConsumer] INFO: ${msg}`, ctx || ''),
  // eslint-disable-next-line no-console
  warn: (msg, ctx) => console.warn(`[NotificationConsumer] WARN: ${msg}`, ctx || ''),
  // eslint-disable-next-line no-console
  error: (msg, ctx) => console.error(`[NotificationConsumer] ERROR: ${msg}`, ctx || ''),
};

export class NotificationConsumer {
  private consumer: RabbitMQConsumer;
  private readonly logger: ConsumerLogger;

  // Hook for simulating errors in unit/chaos tests
  private failureHook?: (routingKey: string, payload: unknown, retryCount: number) => Promise<void>;

  constructor(config?: NotificationConsumerConfig) {
    this.logger = config?.logger || defaultLogger;

    const options: RabbitMQConsumerOptions = {
      queueName: config?.queueName || 'notification_events_q',
      exchange: config?.exchange || 'hoppy_topic_exchange',
      bindings: ['event.*', 'user.registered'],
      dlxExchange: config?.dlxExchange || 'hoppy_dlx',
      dlqName: config?.dlqName || 'dead_letter_q',
      secondaryDlqName: config?.secondaryDlqName ?? 'notification_dlq',
      maxRetries: config?.maxRetries ?? 3,
      retryDelayMs: config?.retryDelayMs ?? 1000,
      prefetch: config?.prefetch ?? 10,
    };

    this.consumer = new RabbitMQConsumer(this.logger, options);
    this.consumer.registerHandler((content, msg) => this.processMessage(content, msg));
  }

  get underlyingConsumer(): RabbitMQConsumer {
    return this.consumer;
  }

  setFailureHook(
    hook?: (routingKey: string, payload: unknown, retryCount: number) => Promise<void>,
  ): void {
    this.failureHook = hook;
  }

  async connect(rabbitUrl: string): Promise<void> {
    await this.consumer.connect(rabbitUrl);
  }

  async start(): Promise<void> {
    await this.consumer.start();
  }

  async close(): Promise<void> {
    await this.consumer.close();
  }

  async replayDeadLetters(options?: {
    fromQueue?: string;
    targetQueue?: string;
    maxMessages?: number;
  }): Promise<{ replayedCount: number; errors: string[] }> {
    return this.consumer.replayDeadLetters(options);
  }

  async processMessage(content: unknown, msg: ConsumeMessage): Promise<void> {
    const routingKey = msg.fields.routingKey;
    const headers = msg.properties.headers || {};
    const retryCount = Number(headers['x-retry-count'] || 0);

    // Chaos / test injection hook
    if (this.failureHook) {
      await this.failureHook(routingKey, content, retryCount);
    }

    const payload = content as {
      eventId?: string;
      eventType?: string;
      data?: Record<string, unknown>;
    };

    const data = payload?.data || {};

    if (routingKey === 'event.cancelled') {
      const eventId = (data.eventId || payload.eventId) as string;
      const organizerId = (data.organizerId || 'unknown_organizer') as string;
      const reason = (data.reason || 'None provided') as string;

      // Idempotency: Prevent duplicate notifications upon message redelivery
      const existing = await Notification.findOne({
        userId: organizerId,
        type: 'EVENT_CANCELLED',
        'metadata.eventId': eventId,
      });

      if (existing) {
        this.logger.info(
          `Notification already created for cancelled event ${eventId}. Skipping duplicate.`,
          {
            eventId,
            userId: organizerId,
          },
        );
        return;
      }

      await Notification.create({
        userId: organizerId,
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: `Your event was marked as cancelled. Reason: ${reason}`,
        metadata: { eventId, reason },
      });

      this.logger.info(`Persisted EVENT_CANCELLED notification for user ${organizerId}`, {
        eventId,
      });
    } else if (routingKey === 'user.registered') {
      const userId = (data.userId || 'unknown_user') as string;
      const interests = Array.isArray(data.interests) ? (data.interests as string[]) : [];

      // Idempotency: Prevent duplicate welcome notifications on redeliveries
      const existing = await Notification.findOne({
        userId,
        type: 'WELCOME',
      });

      if (existing) {
        this.logger.info(
          `Welcome notification already exists for user ${userId}. Skipping duplicate.`,
          {
            userId,
          },
        );
        return;
      }

      const interestText = interests.length > 0 ? interests.join(', ') : 'trending hobbies';

      await Notification.create({
        userId,
        type: 'WELCOME',
        title: 'Welcome to Hoppy! 🐇',
        message: `Explore hobbies matching your interests: ${interestText}`,
        metadata: { userId },
      });

      this.logger.info(`Persisted WELCOME notification for user ${userId}`, { userId });
    } else {
      this.logger.info(`Unhandled notification event routing key: ${routingKey}. Acknowledged.`, {
        routingKey,
      });
    }
  }
}
