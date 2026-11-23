import { DomainEvents, createDomainEvent } from '@hoppy/shared';
import { ConsumeMessage } from 'amqplib';

import { HobbyReviewConsumer } from '../../src/consumers/review.consumer';
import { IHobby } from '../../src/models/Hobby';
import { HobbyService } from '../../src/services/hobby.service';

describe('HobbyReviewConsumer Unit Tests', () => {
  let consumer: HobbyReviewConsumer;
  let mockHobbyService: jest.Mocked<HobbyService>;

  const targetHobbyId = '507f1f77bcf86cd799439011';

  beforeEach(() => {
    mockHobbyService = {
      applyReviewPopularity: jest.fn(),
    } as unknown as jest.Mocked<HobbyService>;

    consumer = new HobbyReviewConsumer({
      hobbyService: mockHobbyService,
    });
  });

  function makeRawMessage(routingKey = 'review.created'): ConsumeMessage {
    return {
      fields: {
        deliveryTag: 1,
        redelivered: false,
        exchange: 'hoppy_topic_exchange',
        routingKey,
        consumerTag: 'hobby-consumer-tag',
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
        messageId: 'hobby-msg-id-1',
        timestamp: Date.now(),
        type: undefined,
        userId: undefined,
        appId: undefined,
        clusterId: undefined,
      },
      content: Buffer.from(''),
    };
  }

  it('adjusts matching hobby popularity using rating-times-two rule when targetType is HOBBY', async () => {
    const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
      targetId: targetHobbyId,
      targetType: 'HOBBY',
      rating: 5,
      aggregateAvg: 5.0,
    });

    (mockHobbyService.applyReviewPopularity as jest.Mock).mockResolvedValue({
      updated: true,
      hobby: { id: targetHobbyId, popularity: 88 } as unknown as IHobby,
      increment: 10,
    });

    await consumer.processMessage(domainEvent, makeRawMessage());

    expect(mockHobbyService.applyReviewPopularity).toHaveBeenCalledWith({
      eventId: domainEvent.eventId,
      targetId: targetHobbyId,
      rating: 5,
      eventTimestamp: new Date(domainEvent.timestamp),
    });
  });

  it('ignores review.created events targeting EVENT and leaves hobbies untouched', async () => {
    const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
      targetId: '123e4567-e89b-12d3-a456-426614174000',
      targetType: 'EVENT',
      rating: 5,
      aggregateAvg: 5.0,
    });

    await consumer.processMessage(domainEvent, makeRawMessage());

    expect(mockHobbyService.applyReviewPopularity).not.toHaveBeenCalled();
  });

  it('throws an error on malformed or unparseable event payload to trigger consumer retry pipeline', async () => {
    const malformed = {
      eventId: 'invalid-uuid',
      eventType: 'review.created',
      data: { invalid: true },
    };

    await expect(consumer.processMessage(malformed, makeRawMessage())).rejects.toThrow();
    expect(mockHobbyService.applyReviewPopularity).not.toHaveBeenCalled();
  });
});
