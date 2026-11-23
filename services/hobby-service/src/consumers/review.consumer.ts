import {
  ConsumerLogger,
  DomainEvents,
  parseDomainEvent,
  RabbitMQConsumer,
  RabbitMQConsumerOptions,
  ReviewCreatedPayload,
} from '@hoppy/shared';
import { ConsumeMessage } from 'amqplib';

import { logger as appLogger } from '../config/logger';
import { HobbyService } from '../services/hobby.service';

export interface HobbyReviewConsumerConfig {
  queueName?: string;
  exchange?: string;
  dlxExchange?: string;
  dlqName?: string;
  secondaryDlqName?: string;
  maxRetries?: number;
  retryDelayMs?: number;
  prefetch?: number;
  logger?: ConsumerLogger;
  hobbyService?: HobbyService;
}

const defaultLogger: ConsumerLogger = {
  info: (msg, ctx) => appLogger.info(`[HobbyReviewConsumer] ${msg}`, ctx),
  warn: (msg, ctx) => appLogger.warn(`[HobbyReviewConsumer] ${msg}`, ctx),
  error: (msg, ctx) => appLogger.error(`[HobbyReviewConsumer] ${msg}`, ctx),
};

let activeConsumer: HobbyReviewConsumer | null = null;

export function setActiveHobbyConsumer(consumer: HobbyReviewConsumer | null): void {
  activeConsumer = consumer;
}

export function getActiveHobbyConsumer(): HobbyReviewConsumer | null {
  return activeConsumer;
}

export function isHobbyRabbitMQConnected(): boolean {
  return activeConsumer ? activeConsumer.isConnected() : false;
}

export class HobbyReviewConsumer {
  private consumer: RabbitMQConsumer;
  private readonly logger: ConsumerLogger;
  private readonly hobbyService: HobbyService;

  // Hook for simulating errors in unit/chaos tests
  private failureHook?: (routingKey: string, payload: unknown, retryCount: number) => Promise<void>;

  constructor(config?: HobbyReviewConsumerConfig) {
    this.logger = config?.logger || defaultLogger;
    this.hobbyService = config?.hobbyService || new HobbyService();

    const options: RabbitMQConsumerOptions = {
      queueName: config?.queueName || 'hobby_updates_q',
      exchange: config?.exchange || 'hoppy_topic_exchange',
      bindings: ['review.created'],
      dlxExchange: config?.dlxExchange || 'hoppy_dlx',
      dlqName: config?.dlqName || 'dead_letter_q',
      secondaryDlqName: config?.secondaryDlqName ?? 'hobby_dlq',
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

      // Acceptance Criteria: HOBBY reviews adjust only the matching hobby's popularity
      if (data.targetType !== 'HOBBY') {
        this.logger.info('Ignoring review.created for non-HOBBY targetType', {
          targetType: data.targetType,
          targetId: data.targetId,
        });
        return;
      }

      this.logger.info('Processing review.created for Hobby popularity synchronization', {
        eventId: domainEvent.eventId,
        targetId: data.targetId,
        rating: data.rating,
        timestamp: domainEvent.timestamp,
      });

      // 3. Atomically adjust the matching hobby's popularity with idempotency check
      const result = await this.hobbyService.applyReviewPopularity({
        eventId: domainEvent.eventId,
        targetId: data.targetId,
        rating: data.rating,
        eventTimestamp: new Date(domainEvent.timestamp),
      });

      this.logger.info('Applied review popularity adjustment to Hobby', {
        targetId: data.targetId,
        updated: result.updated,
        reason: result.reason,
        increment: result.increment,
        popularity: result.hobby?.popularity,
      });
    }
  }
}
