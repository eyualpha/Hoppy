import {
  DomainEvents,
  RabbitMQEventPublisher,
  createDomainEvent,
  parseDomainEvent,
  type DomainEvent,
} from '@hoppy/shared';

import { config } from '../config';
import { logger } from '../config/logger';
import { OutboxEvent } from '../models/OutboxEvent';

export interface DomainEventPublisherInterface {
  publish(event: DomainEvent): Promise<void>;
}

export class ReviewEventPublisher {
  private publisher: RabbitMQEventPublisher;
  private timer: NodeJS.Timeout | null = null;
  private stopped = true;
  private inFlight: Promise<void> | null = null;

  constructor(customPublisher?: RabbitMQEventPublisher) {
    this.publisher = customPublisher || new RabbitMQEventPublisher(logger);
  }

  async connect(rabbitUrl: string = config.rabbitUrl): Promise<void> {
    try {
      await this.publisher.connect(rabbitUrl);
      this.startOutboxDispatcher();
      logger.info('Connected to RabbitMQ for Review Service');
    } catch (err) {
      logger.warn('Failed to connect to RabbitMQ initially; outbox dispatcher will retry', {
        error: err instanceof Error ? err.message : String(err),
      });
      this.startOutboxDispatcher();
    }
  }

  public isConnected(): boolean {
    return this.publisher.isConnected();
  }

  async close(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.inFlight;
    try {
      await this.publisher.close();
    } catch (err) {
      logger.warn('Error closing RabbitMQ publisher', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  startOutboxDispatcher(intervalMs = 2000): void {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    const loop = async () => {
      if (this.stopped) {
        return;
      }
      this.inFlight = this.dispatchPendingEvents().then(() => undefined);
      try {
        await this.inFlight;
      } catch (err) {
        logger.error('Error dispatching pending outbox events', {
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (!this.stopped) {
          this.timer = setTimeout(() => void loop(), intervalMs);
        }
      }
    };
    void loop();
  }

  async dispatchPendingEvents(batchSize = 25): Promise<number> {
    const pendingEvents = await OutboxEvent.find({ publishedAt: null })
      .sort({ createdAt: 1 })
      .limit(batchSize)
      .exec();

    let publishedCount = 0;
    for (const record of pendingEvents) {
      try {
        const event = parseDomainEvent(record.payload);
        await this.publisher.publish(event);
        record.publishedAt = new Date();
        await record.save();
        publishedCount++;
      } catch (err) {
        logger.error('Failed to publish outbox event', {
          eventId: record.eventId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return publishedCount;
  }

  async publishReviewCreated(data: {
    targetId: string;
    targetType: 'EVENT' | 'HOBBY';
    rating: number;
    aggregateAvg: number;
  }): Promise<{ eventId: string }> {
    const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
      targetId: data.targetId,
      targetType: data.targetType,
      rating: data.rating,
      aggregateAvg: data.aggregateAvg,
    });

    // 1. Atomically store event in MongoDB Outbox
    const outboxRecord = await OutboxEvent.create({
      eventId: domainEvent.eventId,
      eventType: domainEvent.eventType,
      payload: domainEvent,
      publishedAt: null,
    });

    // 2. Attempt immediate publishing; if it succeeds, mark publishedAt
    try {
      await this.publisher.publish(domainEvent);
      outboxRecord.publishedAt = new Date();
      await outboxRecord.save();
    } catch (publishErr) {
      logger.warn('Immediate publish failed; outbox dispatcher will retry in background', {
        eventId: domainEvent.eventId,
        error: publishErr instanceof Error ? publishErr.message : String(publishErr),
      });
    }

    return { eventId: domainEvent.eventId };
  }
}

export const reviewEventPublisher = new ReviewEventPublisher();
