import {
  ConsumerLogger,
  DomainEvents,
  parseDomainEvent,
  RabbitMQConsumer,
  RabbitMQConsumerOptions,
  ReviewCreatedPayload,
} from '@hoppy/shared';
import { ConsumeMessage } from 'amqplib';

import { prisma as defaultPrisma } from '../config/database';
import { logger as appLogger } from '../config/logger';
import { EventRepository } from '../repositories/event.repository';

export interface EventReviewConsumerConfig {
  queueName?: string;
  exchange?: string;
  dlxExchange?: string;
  dlqName?: string;
  secondaryDlqName?: string;
  maxRetries?: number;
  retryDelayMs?: number;
  prefetch?: number;
  logger?: ConsumerLogger;
  eventRepository?: EventRepository;
}

const defaultLogger: ConsumerLogger = {
  info: (msg, ctx) => appLogger.info(`[EventReviewConsumer] ${msg}`, ctx),
  warn: (msg, ctx) => appLogger.warn(`[EventReviewConsumer] ${msg}`, ctx),
  error: (msg, ctx) => appLogger.error(`[EventReviewConsumer] ${msg}`, ctx),
};

export class EventReviewConsumer {
  private consumer: RabbitMQConsumer;
  private readonly logger: ConsumerLogger;
  private readonly eventRepository: EventRepository;

  // Hook for simulating errors in unit/chaos tests
  private failureHook?: (routingKey: string, payload: unknown, retryCount: number) => Promise<void>;

  constructor(config?: EventReviewConsumerConfig) {
    this.logger = config?.logger || defaultLogger;
    this.eventRepository = config?.eventRepository || new EventRepository(defaultPrisma);

    const options: RabbitMQConsumerOptions = {
      queueName: config?.queueName || 'event_updates_q',
      exchange: config?.exchange || 'hoppy_topic_exchange',
      bindings: ['review.created'],
      dlxExchange: config?.dlxExchange || 'hoppy_dlx',
      dlqName: config?.dlqName || 'dead_letter_q',
      secondaryDlqName: config?.secondaryDlqName ?? 'event_dlq',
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

  public isConnected(): boolean {
    return this.consumer.isConnected();
  }

  setFailureHook(
    hook?: (routingKey: string, payload: unknown, retryCount: number) => Promise<void>,
  ): void {
    this.failureHook = hook;
  }

  async connect(rabbitUrl: string): Promise<void> {
    await this.consumer.connect(rabbitUrl);
  }

  async close(): Promise<void> {
    await this.consumer.close();
  }

  async processMessage(content: unknown, rawMessage: ConsumeMessage): Promise<void> {
    const routingKey = rawMessage.fields.routingKey;
    const retryCount = Number(rawMessage.properties.headers?.['x-retry-count'] || 0);

    // 1. Trigger failure hook if registered (for chaos & poison test cases)
    if (this.failureHook) {
      await this.failureHook(routingKey, content, retryCount);
    }

    // 2. Validate versioned domain event envelope using shared schema parser
    // Throws an error on malformed/invalid payload, triggering RabbitMQConsumer retry/DLQ pipeline
    const domainEvent = parseDomainEvent(content);

    if (domainEvent.eventType === DomainEvents.REVIEW_CREATED) {
      const data = domainEvent.data as ReviewCreatedPayload;

      // Acceptance Criteria: EVENT reviews update only the matching event's average rating
      if (data.targetType !== 'EVENT') {
        this.logger.info('Ignoring review.created for non-EVENT targetType', {
          targetType: data.targetType,
          targetId: data.targetId,
        });
        return;
      }

      this.logger.info('Processing review.created for Event read model synchronization', {
        eventId: domainEvent.eventId,
        targetId: data.targetId,
        rating: data.rating,
        aggregateAvg: data.aggregateAvg,
        timestamp: domainEvent.timestamp,
      });

      // 3. Atomically update the matching event's average rating with idempotency & snapshot ordering
      const result = await this.eventRepository.applyReviewAggregate({
        eventId: domainEvent.eventId,
        targetId: data.targetId,
        rating: data.rating,
        aggregateAvg: data.aggregateAvg,
        eventTimestamp: new Date(domainEvent.timestamp),
      });

      this.logger.info('Applied review aggregate to Event', {
        targetId: data.targetId,
        updated: result.updated,
        reason: result.reason,
        averageRating: result.event?.averageRating,
      });
    }
  }
}
