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
    attendees?: Array<{ userId: string; status: 'GOING' | 'MAYBE' | 'NOT_GOING' }>,
  ): Promise<DomainEvent> {
    return createDomainEvent(DomainEvents.EVENT_CANCELLED, {
      eventId,
      organizerId,
      reason,
      ...(attendees ? { attendees } : {}),
    });
  }
}

let globalPublisher: RabbitMQEventPublisher | null = null;

export function setGlobalEventPublisher(pub: RabbitMQEventPublisher | null): void {
  globalPublisher = pub;
}

export function isEventRabbitMQConnected(): boolean {
  return globalPublisher ? globalPublisher.isConnected() : false;
}

export { RabbitMQEventPublisher };
