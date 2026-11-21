import { EventEmitter } from 'events';

import { Channel, ChannelModel, ConsumeMessage, GetMessage } from 'amqplib';

import {
  DEFAULT_DLX_EXCHANGE,
  DEFAULT_PRIMARY_DLQ,
  DEFAULT_SERVICE_DLQ,
  DOMAIN_EVENT_EXCHANGE,
  RabbitMQConsumer,
} from '../src/events';

jest.mock('amqplib', () => ({
  __esModule: true,
  default: { connect: jest.fn() },
}));

describe('RabbitMQConsumer (Shared Reusable Consumer)', () => {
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
    channel.consume = jest.fn().mockResolvedValue({ consumerTag: 'test-consumer-tag' });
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

  function createMockMessage(options?: {
    routingKey?: string;
    exchange?: string;
    content?: object | string;
    headers?: Record<string, unknown>;
  }): ConsumeMessage {
    const contentStr =
      typeof options?.content === 'string'
        ? options?.content
        : JSON.stringify(
            options?.content || {
              eventId: '123e4567-e89b-12d3-a456-426614174000',
              eventType: 'event.cancelled',
              data: { eventId: '123' },
            },
          );

    return {
      fields: {
        deliveryTag: 1,
        redelivered: false,
        exchange: options?.exchange ?? DOMAIN_EVENT_EXCHANGE,
        routingKey: options?.routingKey ?? 'event.cancelled',
        consumerTag: 'test-consumer-tag',
      },
      properties: {
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        headers: options?.headers ?? {},
        deliveryMode: 2,
        priority: 0,
        correlationId: 'test-corr-id',
        replyTo: undefined,
        expiration: undefined,
        messageId: 'msg-uuid-1',
        timestamp: Date.now(),
        type: undefined,
        userId: undefined,
        appId: 'test-service',
        clusterId: undefined,
      },
      content: Buffer.from(contentStr),
    };
  }

  function createMockGetMessage(options?: {
    routingKey?: string;
    exchange?: string;
    content?: object | string;
    headers?: Record<string, unknown>;
  }): GetMessage {
    const msg = createMockMessage(options);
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

  describe('1. Topology Setup & Configuration', () => {
    it('declares durable topic exchange, fanout DLX, primary and secondary DLQs, retry queue and main queue', async () => {
      const { channel } = createMockChannel();
      const consumer = new RabbitMQConsumer(logger, {
        queueName: 'notification_events_q',
        bindings: ['event.*', 'user.registered'],
        secondaryDlqName: DEFAULT_SERVICE_DLQ,
        prefetch: 15,
        maxRetries: 3,
      });

      await consumer.setChannel(channel);

      // Main domain exchange
      expect(channel.assertExchange).toHaveBeenCalledWith(DOMAIN_EVENT_EXCHANGE, 'topic', {
        durable: true,
      });

      // DLX & DLQs
      expect(channel.assertExchange).toHaveBeenCalledWith(DEFAULT_DLX_EXCHANGE, 'fanout', {
        durable: true,
      });
      expect(channel.assertQueue).toHaveBeenCalledWith(DEFAULT_PRIMARY_DLQ, { durable: true });
      expect(channel.bindQueue).toHaveBeenCalledWith(DEFAULT_PRIMARY_DLQ, DEFAULT_DLX_EXCHANGE, '');
      expect(channel.assertQueue).toHaveBeenCalledWith(DEFAULT_SERVICE_DLQ, { durable: true });
      expect(channel.bindQueue).toHaveBeenCalledWith(DEFAULT_SERVICE_DLQ, DEFAULT_DLX_EXCHANGE, '');

      // Isolated Retry Exchange and Queue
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
      expect(channel.bindQueue).toHaveBeenCalledWith(
        'notification_events_q.retry',
        'notification_events_q.retry',
        'notification_events_q',
      );

      // Main consumer queue with DLX settings
      expect(channel.assertQueue).toHaveBeenCalledWith('notification_events_q', {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': DEFAULT_DLX_EXCHANGE,
          'x-max-priority': 10,
        },
      });

      // Bindings
      expect(channel.bindQueue).toHaveBeenCalledWith(
        'notification_events_q',
        DOMAIN_EVENT_EXCHANGE,
        'event.*',
      );
      expect(channel.bindQueue).toHaveBeenCalledWith(
        'notification_events_q',
        DOMAIN_EVENT_EXCHANGE,
        'user.registered',
      );

      // Prefetch
      expect(channel.prefetch).toHaveBeenCalledWith(15);
    });
  });

  describe('2. Successful Message Processing & Acknowledgement', () => {
    it('acknowledges message and does not publish to retry or DLX when handler succeeds', async () => {
      const { channel } = createMockChannel();
      const consumer = new RabbitMQConsumer(logger, {
        queueName: 'notification_events_q',
      });
      await consumer.setChannel(channel);

      const handlerMock = jest.fn().mockResolvedValue(undefined);
      consumer.registerHandler(handlerMock);

      const msg = createMockMessage();
      await consumer.handleMessage(msg);

      expect(handlerMock).toHaveBeenCalledTimes(1);
      expect(channel.ack).toHaveBeenCalledWith(msg);
      expect(channel.publish).not.toHaveBeenCalled();
    });
  });

  describe('3. Isolated Bounded Retry & Backoff (No Rebroadcast)', () => {
    it('routes transient failure to isolated retry queue with incremented x-retry-count and does NOT publish to topic exchange', async () => {
      const { channel } = createMockChannel();
      const consumer = new RabbitMQConsumer(logger, {
        queueName: 'notification_events_q',
        retryDelayMs: 500,
        backoffMultiplier: 2,
        maxRetries: 3,
      });
      await consumer.setChannel(channel);

      consumer.registerHandler(
        jest.fn().mockRejectedValue(new Error('Transient database timeout')),
      );

      const msg = createMockMessage({ headers: { 'x-retry-count': 0 } });
      await consumer.handleMessage(msg);

      // Must acknowledge the old message once handed off to retry queue
      expect(channel.ack).toHaveBeenCalledWith(msg);

      // Verify publication to retry exchange (NOT hoppy_topic_exchange)
      expect(channel.publish).toHaveBeenCalledTimes(1);
      const [targetExchange, routingKey, , publishOptions] = jest.mocked(channel.publish).mock
        .calls[0];

      expect(targetExchange).toBe('notification_events_q.retry');
      expect(routingKey).toBe('notification_events_q');
      expect(publishOptions!.expiration).toBe('500'); // initial delay
      expect(publishOptions!.persistent).toBe(true);
      expect(publishOptions!.headers['x-retry-count']).toBe(1);
      expect(publishOptions!.headers['x-last-error']).toBe('Transient database timeout');
      expect(publishOptions!.headers['x-original-routing-key']).toBe('event.cancelled');
    });

    it('calculates exponential backoff delay correctly on subsequent retries', async () => {
      const { channel } = createMockChannel();
      const consumer = new RabbitMQConsumer(logger, {
        queueName: 'notification_events_q',
        retryDelayMs: 500,
        backoffMultiplier: 2,
        maxRetries: 3,
      });
      await consumer.setChannel(channel);

      consumer.registerHandler(jest.fn().mockRejectedValue(new Error('Flaky network')));

      // Attempt with existing retry count 1 -> should schedule next with 500 * 2^1 = 1000ms
      const msg = createMockMessage({ headers: { 'x-retry-count': 1 } });
      await consumer.handleMessage(msg);

      const [, , , publishOptions] = jest.mocked(channel.publish).mock.calls[0];
      expect(publishOptions!.expiration).toBe('1000');
      expect(publishOptions!.headers['x-retry-count']).toBe(2);
    });
  });

  describe('4. Dead-Letter Routing on Poison Messages (maxRetries exceeded)', () => {
    it('routes message to hoppy_dlx when x-retry-count reaches maxRetries (3)', async () => {
      const { channel } = createMockChannel();
      const consumer = new RabbitMQConsumer(logger, {
        queueName: 'notification_events_q',
        dlxExchange: 'hoppy_dlx',
        maxRetries: 3,
      });
      await consumer.setChannel(channel);

      consumer.registerHandler(jest.fn().mockRejectedValue(new Error('Permanent schema mismatch')));

      // Arrives with x-retry-count = 3
      const msg = createMockMessage({
        headers: {
          'x-retry-count': 3,
          'x-original-routing-key': 'event.cancelled',
        },
      });
      await consumer.handleMessage(msg);

      expect(channel.publish).toHaveBeenCalledTimes(1);
      const [targetExchange, routingKey, , publishOptions] = jest.mocked(channel.publish).mock
        .calls[0];

      expect(targetExchange).toBe('hoppy_dlx');
      expect(routingKey).toBe('event.cancelled');
      expect(publishOptions!.persistent).toBe(true);
      expect(publishOptions!.headers).toMatchObject({
        'x-retry-count': 3,
        'x-death-reason': 'max-retries-exceeded',
        'x-original-routing-key': 'event.cancelled',
        'x-error-message': 'Permanent schema mismatch',
      });
      expect(publishOptions!.headers['x-error-stack']).toBeDefined();
      expect(publishOptions!.headers['x-failed-at']).toBeDefined();

      // Original message acknowledged from main queue after safe DLX handoff
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it('immediately dead-letters unparseable non-JSON poison pills to hoppy_dlx', async () => {
      const { channel } = createMockChannel();
      const consumer = new RabbitMQConsumer(logger, { queueName: 'notification_events_q' });
      await consumer.setChannel(channel);

      const msg = createMockMessage({ content: 'INVALID_NON_JSON_CORRUPTED_BYTES' });
      await consumer.handleMessage(msg);

      expect(channel.publish).toHaveBeenCalledTimes(1);
      const [targetExchange] = jest.mocked(channel.publish).mock.calls[0];
      expect(targetExchange).toBe('hoppy_dlx');
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });

  describe('5. Dead-Letter Replay Procedure', () => {
    it('drains DLQ, resets retry counter, strips error diagnostics, and delivers directly to target queue', async () => {
      const { channel } = createMockChannel();
      const consumer = new RabbitMQConsumer(logger, { queueName: 'notification_events_q' });
      await consumer.setChannel(channel);

      const deadLetterMsg = createMockGetMessage({
        headers: {
          'x-retry-count': 3,
          'x-death-reason': 'max-retries-exceeded',
          'x-error-message': 'Previous bug',
        },
      });

      // channel.get returns deadLetterMsg on 1st call, then false/null on 2nd call
      jest.mocked(channel.get).mockResolvedValueOnce(deadLetterMsg).mockResolvedValueOnce(false);

      const result = await consumer.replayDeadLetters({
        fromQueue: 'dead_letter_q',
        targetQueue: 'notification_events_q',
      });

      expect(result.replayedCount).toBe(1);
      expect(result.errors).toHaveLength(0);

      // Re-published to target queue via default exchange ""
      expect(channel.publish).toHaveBeenCalledWith(
        '',
        'notification_events_q',
        deadLetterMsg.content,
        expect.objectContaining({
          persistent: true,
          headers: expect.objectContaining({
            'x-retry-count': 0,
            'x-replayed-from': 'dead_letter_q',
          }),
        }),
      );

      // Cleared poison headers
      const [, , , pubOptions] = jest.mocked(channel.publish).mock.calls[0];
      expect(pubOptions!.headers['x-death-reason']).toBeUndefined();
      expect(pubOptions!.headers['x-error-message']).toBeUndefined();

      // Original DLQ message acknowledged
      expect(channel.ack).toHaveBeenCalledWith(deadLetterMsg);
    });
  });
});
