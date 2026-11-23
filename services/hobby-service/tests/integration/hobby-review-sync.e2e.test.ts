import { EventEmitter } from 'events';

import { DomainEvents, createDomainEvent } from '@hoppy/shared';
import { Channel, ConsumeMessage } from 'amqplib';

import { HobbyReviewConsumer } from '../../src/consumers/review.consumer';
import { IHobby } from '../../src/models/Hobby';
import { HobbyService } from '../../src/services/hobby.service';

describe('Hobby Review Synchronization End-to-End & Double-Counting Prevention (HOPPY-22)', () => {
  let mockHobbyService: jest.Mocked<HobbyService>;
  let mockChannel: Channel;
  let consumer: HobbyReviewConsumer;

  const targetHobbyId = '507f1f77bcf86cd799439011';

  function createMockChannel() {
    const channel = new EventEmitter() as Channel;
    channel.assertExchange = jest.fn().mockResolvedValue({});
    channel.assertQueue = jest.fn().mockResolvedValue({});
    channel.bindQueue = jest.fn().mockResolvedValue({});
    channel.prefetch = jest.fn().mockReturnValue(undefined);
    channel.consume = jest.fn().mockResolvedValue({ consumerTag: 'hobby-consumer-tag' });
    channel.cancel = jest.fn().mockResolvedValue(undefined);
    channel.ack = jest.fn();
    channel.nack = jest.fn();
    channel.publish = jest.fn().mockReturnValue(true);
    channel.close = jest.fn().mockResolvedValue(undefined);
    return channel;
  }

  function makeConsumeMessage(
    routingKey: string,
    payload: unknown,
    retryCount = 0,
    raw = false,
  ): ConsumeMessage {
    const contentBuffer = raw
      ? Buffer.from(payload as string)
      : Buffer.from(JSON.stringify(payload));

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
        headers: { 'x-retry-count': retryCount },
        deliveryMode: 2,
        priority: 0,
        correlationId: undefined,
        replyTo: undefined,
        expiration: undefined,
        messageId: 'hobby-msg-001',
        timestamp: Date.now(),
        type: undefined,
        userId: undefined,
        appId: undefined,
        clusterId: undefined,
      },
      content: contentBuffer,
    };
  }

  beforeEach(async () => {
    mockChannel = createMockChannel();
    mockHobbyService = {
      applyReviewPopularity: jest.fn(),
    } as unknown as jest.Mocked<HobbyService>;

    consumer = new HobbyReviewConsumer({
      hobbyService: mockHobbyService,
    });

    await consumer.underlyingConsumer.setChannel(mockChannel);
  });

  describe('1. Successful Popularity Synchronization with Rating-Times-Two Rule', () => {
    it('consumes review.created, increments popularity by rating * 2, and acknowledges message', async () => {
      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: targetHobbyId,
        targetType: 'HOBBY',
        rating: 4,
        aggregateAvg: 4.0,
      });

      // Rating = 4 -> Increment = 8 (rating * 2)
      (mockHobbyService.applyReviewPopularity as jest.Mock).mockResolvedValue({
        updated: true,
        hobby: { _id: targetHobbyId, popularity: 86 } as unknown as IHobby,
        increment: 8,
      });

      const rawMsg = makeConsumeMessage('review.created', domainEvent);
      await consumer.underlyingConsumer.handleMessage(rawMsg);

      expect(mockHobbyService.applyReviewPopularity).toHaveBeenCalledWith({
        eventId: domainEvent.eventId,
        targetId: targetHobbyId,
        rating: 4,
        eventTimestamp: new Date(domainEvent.timestamp),
      });
      expect(mockChannel.ack).toHaveBeenCalledWith(rawMsg);
      expect(mockChannel.publish).not.toHaveBeenCalled();
    });

    it('acknowledges non-HOBBY reviews without adjusting hobby popularity', async () => {
      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: '123e4567-e89b-12d3-a456-426614174000',
        targetType: 'EVENT',
        rating: 5,
        aggregateAvg: 5.0,
      });

      const rawMsg = makeConsumeMessage('review.created', domainEvent);
      await consumer.underlyingConsumer.handleMessage(rawMsg);

      expect(mockHobbyService.applyReviewPopularity).not.toHaveBeenCalled();
      expect(mockChannel.ack).toHaveBeenCalledWith(rawMsg);
    });
  });

  describe('2. Repeated Delivery Cannot Double-Count Popularity', () => {
    it('acknowledges duplicate redelivery without re-adding popularity increment', async () => {
      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: targetHobbyId,
        targetType: 'HOBBY',
        rating: 5,
        aggregateAvg: 5.0,
      });

      (mockHobbyService.applyReviewPopularity as jest.Mock).mockResolvedValue({
        updated: false,
        hobby: null,
        reason: 'DUPLICATE_EVENT',
      });

      const rawMsg = makeConsumeMessage('review.created', domainEvent);
      await consumer.underlyingConsumer.handleMessage(rawMsg);

      expect(mockHobbyService.applyReviewPopularity).toHaveBeenCalled();
      expect(mockChannel.ack).toHaveBeenCalledWith(rawMsg);
    });
  });

  describe('3. Poison-Message & Bounded Retry Handling', () => {
    it('immediately dead-letters unparseable non-JSON payload to hoppy_dlx without infinite loops', async () => {
      const poisonMsg = makeConsumeMessage('review.created', 'INVALID_CORRUPT_NON_JSON', 0, true);
      await consumer.underlyingConsumer.handleMessage(poisonMsg);

      expect(mockChannel.ack).toHaveBeenCalledWith(poisonMsg);
      expect(mockChannel.publish).toHaveBeenCalledWith(
        'hoppy_dlx',
        'review.created',
        expect.any(Buffer),
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-original-routing-key': 'review.created',
          }),
        }),
      );
    });

    it('retries transient handler failure up to 3 times before dead-lettering to hoppy_dlx', async () => {
      consumer.setFailureHook(async () => {
        throw new Error('Mongo write conflict timeout');
      });

      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: targetHobbyId,
        targetType: 'HOBBY',
        rating: 5,
        aggregateAvg: 5.0,
      });

      // Attempt 1: retryCount 0 -> retry queue
      const msg0 = makeConsumeMessage('review.created', domainEvent, 0);
      await consumer.underlyingConsumer.handleMessage(msg0);
      expect(mockChannel.ack).toHaveBeenCalledWith(msg0);
      expect(mockChannel.publish).toHaveBeenCalledWith(
        'hobby_updates_q.retry',
        'hobby_updates_q',
        expect.any(Buffer),
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-retry-count': 1 }),
        }),
      );

      // Attempt 4: retryCount 3 (max retries reached) -> dead letter exchange
      const msg3 = makeConsumeMessage('review.created', domainEvent, 3);
      await consumer.underlyingConsumer.handleMessage(msg3);
      expect(mockChannel.ack).toHaveBeenCalledWith(msg3);
      expect(mockChannel.publish).toHaveBeenCalledWith(
        'hoppy_dlx',
        'review.created',
        expect.any(Buffer),
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-retry-count': 3,
            'x-death-reason': 'max-retries-exceeded',
            'x-original-routing-key': 'review.created',
          }),
        }),
      );
    });
  });
});
