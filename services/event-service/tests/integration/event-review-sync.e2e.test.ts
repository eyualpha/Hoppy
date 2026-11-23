import { EventEmitter } from 'events';

import { DomainEvents, createDomainEvent } from '@hoppy/shared';
import { Channel, ConsumeMessage } from 'amqplib';

import { EventReviewConsumer } from '../../src/consumers/review.consumer';
import { EventStatus } from '../../src/generated/prisma';
import { EventRepository } from '../../src/repositories/event.repository';

describe('Event Review Synchronization End-to-End & Poison Message Handling (HOPPY-22)', () => {
  let mockEventRepository: jest.Mocked<EventRepository>;
  let mockChannel: Channel;
  let consumer: EventReviewConsumer;

  const targetEventId = '123e4567-e89b-12d3-a456-426614174000';

  function createMockChannel() {
    const channel = new EventEmitter() as Channel;
    channel.assertExchange = jest.fn().mockResolvedValue({});
    channel.assertQueue = jest.fn().mockResolvedValue({});
    channel.bindQueue = jest.fn().mockResolvedValue({});
    channel.prefetch = jest.fn().mockReturnValue(undefined);
    channel.consume = jest.fn().mockResolvedValue({ consumerTag: 'event-consumer-tag' });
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
        consumerTag: 'event-consumer-tag',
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
        messageId: 'event-msg-001',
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
    mockEventRepository = {
      applyReviewAggregate: jest.fn(),
    } as unknown as jest.Mocked<EventRepository>;

    consumer = new EventReviewConsumer({
      eventRepository: mockEventRepository,
    });

    await consumer.underlyingConsumer.setChannel(mockChannel);
  });

  describe('1. Successful Review Aggregate Synchronization', () => {
    it('consumes review.created, updates event averageRating, and acknowledges the message', async () => {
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

      const rawMsg = makeConsumeMessage('review.created', domainEvent);
      await consumer.underlyingConsumer.handleMessage(rawMsg);

      expect(mockEventRepository.applyReviewAggregate).toHaveBeenCalledWith({
        eventId: domainEvent.eventId,
        targetId: targetEventId,
        rating: 5,
        aggregateAvg: 4.8,
        eventTimestamp: new Date(domainEvent.timestamp),
      });
      expect(mockChannel.ack).toHaveBeenCalledWith(rawMsg);
      expect(mockChannel.publish).not.toHaveBeenCalled();
    });

    it('acknowledges non-EVENT reviews without modifying event read models', async () => {
      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: '507f1f77bcf86cd799439011',
        targetType: 'HOBBY',
        rating: 5,
        aggregateAvg: 5.0,
      });

      const rawMsg = makeConsumeMessage('review.created', domainEvent);
      await consumer.underlyingConsumer.handleMessage(rawMsg);

      expect(mockEventRepository.applyReviewAggregate).not.toHaveBeenCalled();
      expect(mockChannel.ack).toHaveBeenCalledWith(rawMsg);
    });
  });

  describe('2. Idempotency & Stale Snapshot Ordering', () => {
    it('acknowledges duplicate redelivery without updating event rating again', async () => {
      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: targetEventId,
        targetType: 'EVENT',
        rating: 4,
        aggregateAvg: 4.25,
      });

      (mockEventRepository.applyReviewAggregate as jest.Mock).mockResolvedValue({
        updated: false,
        event: { id: targetEventId, averageRating: 4.25 },
        reason: 'DUPLICATE_EVENT',
      });

      const rawMsg = makeConsumeMessage('review.created', domainEvent);
      await consumer.underlyingConsumer.handleMessage(rawMsg);

      expect(mockEventRepository.applyReviewAggregate).toHaveBeenCalled();
      expect(mockChannel.ack).toHaveBeenCalledWith(rawMsg);
    });

    it('acknowledges stale out-of-order snapshot without regressing newer rating', async () => {
      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: targetEventId,
        targetType: 'EVENT',
        rating: 3,
        aggregateAvg: 3.5,
      });

      (mockEventRepository.applyReviewAggregate as jest.Mock).mockResolvedValue({
        updated: false,
        event: { id: targetEventId, averageRating: 4.8 },
        reason: 'STALE_SNAPSHOT',
      });

      const rawMsg = makeConsumeMessage('review.created', domainEvent);
      await consumer.underlyingConsumer.handleMessage(rawMsg);

      expect(mockEventRepository.applyReviewAggregate).toHaveBeenCalled();
      expect(mockChannel.ack).toHaveBeenCalledWith(rawMsg);
    });
  });

  describe('3. Poison-Message & Bounded Retry Handling', () => {
    it('immediately dead-letters unparseable non-JSON payload to hoppy_dlx without infinite retries', async () => {
      const poisonMsg = makeConsumeMessage('review.created', 'INVALID_NON_JSON_CORRUPTED', 0, true);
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

    it('retries transient failure up to 3 times before dead-lettering to hoppy_dlx', async () => {
      consumer.setFailureHook(async () => {
        throw new Error('Database connection timeout');
      });

      const domainEvent = createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: targetEventId,
        targetType: 'EVENT',
        rating: 5,
        aggregateAvg: 5.0,
      });

      // Attempt 1: retryCount 0 -> publishes to isolated retry queue
      const msg0 = makeConsumeMessage('review.created', domainEvent, 0);
      await consumer.underlyingConsumer.handleMessage(msg0);
      expect(mockChannel.ack).toHaveBeenCalledWith(msg0);
      expect(mockChannel.publish).toHaveBeenCalledWith(
        'event_updates_q.retry',
        'event_updates_q',
        expect.any(Buffer),
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-retry-count': 1 }),
        }),
      );

      // Attempt 4: retryCount 3 (max reached) -> publishes to hoppy_dlx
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
