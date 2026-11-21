import { EventEmitter } from 'events';

import { Channel, ChannelModel, ConsumeMessage, GetMessage } from 'amqplib';

import { NotificationConsumer } from '../../src/consumers/notification.consumer';
import { Notification } from '../../src/models/Notification';

jest.mock('../../src/models/Notification', () => ({
  Notification: {
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateMany: jest.fn(),
    countDocuments: jest.fn(),
  },
}));

describe('NotificationConsumer — Bounded Retries & Dead Lettering (HOPPY-18)', () => {
  const logger = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  function createMockChannel() {
    const channel = new EventEmitter() as Channel;
    channel.assertExchange = jest.fn().mockResolvedValue({});
    channel.assertQueue = jest.fn().mockResolvedValue({});
    channel.bindQueue = jest.fn().mockResolvedValue({});
    channel.prefetch = jest.fn().mockReturnValue(undefined);
    channel.consume = jest.fn().mockResolvedValue({ consumerTag: 'notif-consumer-tag' });
    channel.cancel = jest.fn().mockResolvedValue(undefined);
    channel.ack = jest.fn();
    channel.nack = jest.fn();
    channel.publish = jest.fn().mockReturnValue(true);
    channel.get = jest.fn();
    channel.close = jest.fn().mockResolvedValue(undefined);

    const connection = new EventEmitter() as ChannelModel;
    connection.createChannel = jest.fn().mockResolvedValue(channel);
    connection.close = jest.fn().mockResolvedValue(undefined);

    return { connection, channel };
  }

  function createMockMessage(routingKey: string, payload: object, retryCount = 0): ConsumeMessage {
    return {
      fields: {
        deliveryTag: 1,
        redelivered: false,
        exchange: 'hoppy_topic_exchange',
        routingKey,
        consumerTag: 'notif-consumer-tag',
      },
      properties: {
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        headers: { 'x-retry-count': retryCount },
        deliveryMode: 2,
        priority: 0,
        correlationId: 'corr-id-123',
        replyTo: undefined,
        expiration: undefined,
        messageId: 'msg-id-123',
        timestamp: Date.now(),
        type: undefined,
        userId: undefined,
        appId: 'event-service',
        clusterId: undefined,
      },
      content: Buffer.from(JSON.stringify(payload)),
    };
  }

  function createMockGetMessage(routingKey: string, payload: object, retryCount = 0): GetMessage {
    const msg = createMockMessage(routingKey, payload, retryCount);
    return {
      ...msg,
      fields: {
        ...msg.fields,
        messageCount: 0,
      },
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Topology Setup with DLX and Competing DLQs', () => {
    it('configures durable queue, hoppy_dlx, both dead_letter_q and notification_dlq, and isolated retry queue', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      // Asserts hoppy_dlx
      expect(channel.assertExchange).toHaveBeenCalledWith('hoppy_dlx', 'fanout', { durable: true });

      // Asserts primary inspection queue dead_letter_q bound to hoppy_dlx
      expect(channel.assertQueue).toHaveBeenCalledWith('dead_letter_q', { durable: true });
      expect(channel.bindQueue).toHaveBeenCalledWith('dead_letter_q', 'hoppy_dlx', '');

      // Asserts secondary service DLQ notification_dlq bound to hoppy_dlx (reconciling competing DLQ names)
      expect(channel.assertQueue).toHaveBeenCalledWith('notification_dlq', { durable: true });
      expect(channel.bindQueue).toHaveBeenCalledWith('notification_dlq', 'hoppy_dlx', '');

      // Asserts isolated retry queue
      expect(channel.assertExchange).toHaveBeenCalledWith('notification_events_q.retry', 'direct', {
        durable: true,
      });
      expect(channel.assertQueue).toHaveBeenCalledWith('notification_events_q.retry', {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': '',
          'x-dead-letter-routing-key': 'notification_events_q',
        },
      });

      // Asserts main queue
      expect(channel.assertQueue).toHaveBeenCalledWith('notification_events_q', {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': 'hoppy_dlx',
          'x-max-priority': 10,
        },
      });
    });
  });

  describe('2. Successful Notification Handling', () => {
    it('creates in-app notification and acknowledges message for event.cancelled', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      (Notification.findOne as jest.Mock).mockResolvedValue(null);
      (Notification.create as jest.Mock).mockResolvedValue({ id: 'notif-1' });

      const msg = createMockMessage('event.cancelled', {
        eventId: 'event-uuid-1',
        eventType: 'event.cancelled',
        data: {
          eventId: 'event-uuid-1',
          organizerId: 'org-uuid-1',
          reason: 'Venue booked out',
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'org-uuid-1',
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: 'Your event was marked as cancelled. Reason: Venue booked out',
        metadata: { eventId: 'event-uuid-1', reason: 'Venue booked out' },
      });
      expect(channel.ack).toHaveBeenCalledWith(msg);
      expect(channel.publish).not.toHaveBeenCalled();
    });

    it('creates welcome notification and acknowledges message for user.registered', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      (Notification.findOne as jest.Mock).mockResolvedValue(null);
      (Notification.create as jest.Mock).mockResolvedValue({ id: 'notif-2' });

      const msg = createMockMessage('user.registered', {
        eventId: 'event-uuid-2',
        eventType: 'user.registered',
        data: {
          userId: 'user-uuid-1',
          email: 'user@example.com',
          username: 'user1',
          interests: ['bouldering', 'chess'],
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'user-uuid-1',
        type: 'WELCOME',
        title: 'Welcome to Hoppy! 🐇',
        message: 'Explore hobbies matching your interests: bouldering, chess',
        metadata: { userId: 'user-uuid-1' },
      });
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });

  describe('3. Idempotency & Redeliveries (No Duplicate Side Effects)', () => {
    it('acknowledges redelivered event.cancelled message without creating a duplicate notification', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      // Simulate notification already exists in MongoDB
      (Notification.findOne as jest.Mock).mockResolvedValue({
        id: 'existing-notif-id',
        type: 'EVENT_CANCELLED',
        userId: 'org-uuid-1',
      });

      const msg = createMockMessage('event.cancelled', {
        eventId: 'event-uuid-1',
        eventType: 'event.cancelled',
        data: {
          eventId: 'event-uuid-1',
          organizerId: 'org-uuid-1',
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(Notification.create).not.toHaveBeenCalled();
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it('acknowledges redelivered user.registered message without creating duplicate welcome notification', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      (Notification.findOne as jest.Mock).mockResolvedValue({
        id: 'existing-welcome-id',
        type: 'WELCOME',
        userId: 'user-uuid-1',
      });

      const msg = createMockMessage('user.registered', {
        data: { userId: 'user-uuid-1' },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(Notification.create).not.toHaveBeenCalled();
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });

  describe('4. Transient Failures & Bounded Retries', () => {
    it('retries up to 3 times to isolated retry queue without rebroadcasting to topic exchange', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      // Force failure on attempt 0 (initial)
      consumer.setFailureHook(
        jest.fn().mockRejectedValue(new Error('MongoDB replica set election in progress')),
      );

      const msg = createMockMessage('event.cancelled', { data: { eventId: 'event-1' } }, 0);
      await consumer.underlyingConsumer.handleMessage(msg);

      // Verify original message is acknowledged so it does not stay unacked
      expect(channel.ack).toHaveBeenCalledWith(msg);

      // Verify routing to isolated retry queue
      expect(channel.publish).toHaveBeenCalledWith(
        'notification_events_q.retry',
        'notification_events_q',
        msg.content,
        expect.objectContaining({
          persistent: true,
          headers: expect.objectContaining({
            'x-retry-count': 1,
            'x-last-error': 'MongoDB replica set election in progress',
            'x-original-routing-key': 'event.cancelled',
            'x-original-exchange': 'hoppy_topic_exchange',
          }),
        }),
      );
    });

    it('recovers on transient retry attempt 2 without dead-lettering', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      (Notification.findOne as jest.Mock).mockResolvedValue(null);
      (Notification.create as jest.Mock).mockResolvedValue({ id: 'recovered-notif' });

      // No failure hook - transient outage recovered on retry 2
      const msg = createMockMessage(
        'event.cancelled',
        {
          data: { eventId: 'event-1', organizerId: 'org-1', reason: 'Storm' },
        },
        2, // retry count = 2
      );

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(Notification.create).toHaveBeenCalled();
      expect(channel.ack).toHaveBeenCalledWith(msg);
      // Ensure NOT sent to DLX
      expect(channel.publish).not.toHaveBeenCalled();
    });
  });

  describe('5. Poison Message Isolation (Dead-Lettering to hoppy_dlx after 3 retries)', () => {
    it('routes poison message to hoppy_dlx when retry count reaches 3 and retains full error history', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      consumer.setFailureHook(
        jest.fn().mockRejectedValue(new Error('Fatal unrecoverable formatting error')),
      );

      // Arrives with retryCount = 3
      const msg = createMockMessage('event.cancelled', { data: { eventId: 'poison-event' } }, 3);
      await consumer.underlyingConsumer.handleMessage(msg);

      expect(channel.publish).toHaveBeenCalledWith(
        'hoppy_dlx',
        'event.cancelled',
        msg.content,
        expect.objectContaining({
          persistent: true,
          headers: expect.objectContaining({
            'x-retry-count': 3,
            'x-death-reason': 'max-retries-exceeded',
            'x-error-message': 'Fatal unrecoverable formatting error',
            'x-original-routing-key': 'event.cancelled',
            'x-original-exchange': 'hoppy_topic_exchange',
          }),
        }),
      );

      // Verify failure timestamp and stack trace are preserved for ops inspection
      const [, , , pubOptions] = jest.mocked(channel.publish).mock.calls[0];
      expect(pubOptions!.headers['x-failed-at']).toBeDefined();
      expect(pubOptions!.headers['x-error-stack']).toBeDefined();

      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });

  describe('6. Replay Procedure', () => {
    it('successfully drains dead_letter_q and returns messages to notification_events_q with reset retry counters', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      const poisonMsg = createMockGetMessage(
        'event.cancelled',
        { data: { eventId: 'replayed-event' } },
        3,
      );

      jest.mocked(channel.get).mockResolvedValueOnce(poisonMsg).mockResolvedValueOnce(false);

      const result = await consumer.replayDeadLetters({
        fromQueue: 'dead_letter_q',
        targetQueue: 'notification_events_q',
      });

      expect(result.replayedCount).toBe(1);
      expect(result.errors).toHaveLength(0);

      expect(channel.publish).toHaveBeenCalledWith(
        '',
        'notification_events_q',
        poisonMsg.content,
        expect.objectContaining({
          persistent: true,
          headers: expect.objectContaining({
            'x-retry-count': 0,
            'x-replayed-from': 'dead_letter_q',
          }),
        }),
      );

      expect(channel.ack).toHaveBeenCalledWith(poisonMsg);
    });
  });
});
