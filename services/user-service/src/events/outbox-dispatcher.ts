import { parseDomainEvent, type DomainEvent } from '@hoppy/shared';

import { logger } from '../config/logger';
import { UserRepository } from '../repositories/user.repository';

export interface DomainEventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

export class OutboxDispatcher {
  private stopped = true;
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<void> | null = null;

  constructor(
    private readonly userRepository: UserRepository,
    private readonly publisher: DomainEventPublisher,
    private readonly pollIntervalMs = 1000,
  ) {}

  start(): void {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    void this.dispatchLoop();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.inFlight;
  }

  async dispatchPendingEvents(): Promise<void> {
    const pendingEvents = await this.userRepository.findPendingOutboxEvents(25);
    for (const pendingEvent of pendingEvents) {
      try {
        const event = parseDomainEvent(pendingEvent.payload);
        if (event.eventId !== pendingEvent.eventId || event.eventType !== pendingEvent.eventType) {
          throw new Error('Outbox metadata does not match the stored event envelope');
        }

        await this.publisher.publish(event);
        await this.userRepository.markOutboxEventPublished(event.eventId, new Date());
      } catch (error) {
        logger.error('Failed to dispatch outbox event; it will be retried', {
          eventId: pendingEvent.eventId,
          eventType: pendingEvent.eventType,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private async dispatchLoop(): Promise<void> {
    if (this.stopped) {
      return;
    }

    this.inFlight = this.dispatchPendingEvents();
    try {
      await this.inFlight;
    } catch (error) {
      logger.error('Failed to load pending outbox events; retrying', {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.inFlight = null;
      if (!this.stopped) {
        this.timer = setTimeout(() => {
          this.timer = null;
          void this.dispatchLoop();
        }, this.pollIntervalMs);
      }
    }
  }
}
