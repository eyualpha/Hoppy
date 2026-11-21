import { parseDomainEvent, type DomainEvent } from '@hoppy/shared';

import { logger } from '../config/logger';
import { EventRepository } from '../repositories/event.repository';

export interface EventOutboxPublisher {
  publish(event: DomainEvent): Promise<void>;
}

export class EventOutboxDispatcher {
  private stopped = true;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repository: EventRepository,
    private readonly publisher: EventOutboxPublisher,
    private readonly pollIntervalMs = 1000,
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    void this.dispatchLoop();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  async dispatchPendingEvents(): Promise<void> {
    const pending = await this.repository.findPendingOutboxEvents(25);
    for (const item of pending) {
      try {
        const event = parseDomainEvent(item.payload);
        if (event.eventId !== item.eventId || event.eventType !== item.eventType) {
          throw new Error('Outbox metadata does not match event envelope');
        }
        await this.publisher.publish(event);
        await this.repository.markOutboxEventPublished(event.eventId, new Date());
      } catch (error) {
        logger.error('Failed to dispatch event outbox item', {
          eventId: item.eventId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private async dispatchLoop(): Promise<void> {
    if (this.stopped) return;
    try {
      await this.dispatchPendingEvents();
    } catch (error) {
      logger.error('Failed to load event outbox; retrying', {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (!this.stopped) {
        this.timer = setTimeout(() => void this.dispatchLoop(), this.pollIntervalMs);
      }
    }
  }
}
