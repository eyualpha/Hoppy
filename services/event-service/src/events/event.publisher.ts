import {
  createDomainEvent,
  DomainEvents,
  RabbitMQEventPublisher,
  type DomainEvent,
  type EventCreatedPayload,
} from '@hoppy/shared';

export class EventDomainPublisher {
  static async publishCreated(eventData: EventCreatedPayload): Promise<DomainEvent> {
    return createDomainEvent(DomainEvents.EVENT_CREATED, eventData);
  }

  static async publishCancelled(
    eventId: string,
    organizerId: string,
    reason?: string,
  ): Promise<DomainEvent> {
    return createDomainEvent(DomainEvents.EVENT_CANCELLED, {
      eventId,
      organizerId,
      reason,
    });
  }
}

export { RabbitMQEventPublisher };
