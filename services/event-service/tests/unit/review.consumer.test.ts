import { DomainEvents, createDomainEvent } from '@hoppy/shared';
import { ConsumeMessage } from 'amqplib';

import { EventReviewConsumer } from '../../src/consumers/review.consumer';
import { EventStatus } from '../../src/generated/prisma';
import { EventRepository } from '../../src/repositories/event.repository';

describe('EventReviewConsumer Unit Tests', () => {
  let consumer: EventReviewConsumer;
  let mockEventRepository: jest.Mocked<EventRepository>;

  const targetEventId = '123e4567-e89b-12d3-a456-426614174000';

  beforeEach(() => {
    mockEventRepository = {
      applyReviewAggregate: jest.fn(),
    } as unknown as jest.Mocked<EventRepository>;

    consumer = new EventReviewConsumer({
      eventRepository: mockEventRepository,
    });
  });

  function makeRawMessage(routingKey = 'review.created'): ConsumeMessage {
    return {
      fields: {
        deliveryTag: 1,
        redelivered: false,
        exchange: 'hoppy_topic_exchange',
        routingKey,
        consumerTag: 'event-consumer-tag',
      },
      properties: {
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        headers: {},
        deliveryMode: 2,
        priority: 0,
        correlationId: undefined,
        replyTo: undefined,
        expiration: undefined,
        messageId: 'event-msg-id-1',
        timestamp: Date.now(),
        type: undefined,
        userId: undefined,
        appId: undefined,
        clusterId: undefined,
      },
      content: Buffer.from(''),
    };
  }

  it('updates the matching event averageRating when review.created has targetType EVENT', async () => {
    const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
      targetId: targetEventId,
      targetType: 'EVENT',
      rating: 5,
      aggregateAvg: 4.8,
    });

    (mockEventRepository.applyReviewAggregate as jest.Mock).mockResolvedValue({
      updated: true,
      event: {
        id: targetEventId,
        averageRating: 4.8,
        status: EventStatus.PUBLISHED,
      },
    });

    await consumer.processMessage(domainEvent, makeRawMessage());

    expect(mockEventRepository.applyReviewAggregate).toHaveBeenCalledWith({
      eventId: domainEvent.eventId,
      targetId: targetEventId,
      rating: 5,
      aggregateAvg: 4.8,
      eventTimestamp: new Date(domainEvent.timestamp),
    });
  });

  it('ignores review.created events targeting HOBBY and leaves events untouched', async () => {
    const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
      targetId: '507f1f77bcf86cd799439011',
      targetType: 'HOBBY',
      rating: 4,
      aggregateAvg: 4.0,
    });

    await consumer.processMessage(domainEvent, makeRawMessage());

    expect(mockEventRepository.applyReviewAggregate).not.toHaveBeenCalled();
  });

  it('throws an error on malformed or unparseable event payload to trigger consumer retry pipeline', async () => {
    const malformed = {
      eventId: 'invalid-uuid',
      eventType: 'review.created',
      data: { invalid: true },
    };

    await expect(consumer.processMessage(malformed, makeRawMessage())).rejects.toThrow();
    expect(mockEventRepository.applyReviewAggregate).not.toHaveBeenCalled();
  });
});
