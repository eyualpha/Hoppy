import { EventEmitter } from 'events';

import amqp, { ChannelModel, ConfirmChannel } from 'amqplib';

import {
  DOMAIN_EVENT_EXCHANGE,
  DomainEvent,
  DomainEvents,
  EVENT_VERSION,
  RabbitMQEventPublisher,
} from '../src/events';

jest.mock('amqplib', () => ({
  __esModule: true,
  default: { connect: jest.fn() },
}));

describe('RabbitMQEventPublisher', () => {
  const logger = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  let mockConnection: ChannelModel & EventEmitter;
  let mockChannel: ConfirmChannel & EventEmitter;
  let publisher: RabbitMQEventPublisher;

  function createMockAmqp() {
    mockChannel = new EventEmitter() as ConfirmChannel & EventEmitter;
    mockChannel.assertExchange = jest.fn().mockResolvedValue({});
    mockChannel.close = jest.fn().mockResolvedValue(undefined);
    mockChannel.publish = jest.fn((_exchange, _routingKey, _content, _options, callback) => {
      if (typeof callback === 'function') {
        callback(null);
      }
      return true;
    }) as unknown as ConfirmChannel['publish'];

    mockConnection = new EventEmitter() as ChannelModel & EventEmitter;
    mockConnection.createConfirmChannel = jest.fn().mockResolvedValue(mockChannel);
    mockConnection.close = jest.fn().mockResolvedValue(undefined);

    (amqp.connect as jest.Mock).mockResolvedValue(mockConnection);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    createMockAmqp();
    publisher = new RabbitMQEventPublisher(logger, 50);
  });

  afterEach(async () => {
    await publisher.close().catch(() => {});
  });

  it('connects to RabbitMQ and creates a confirm channel', async () => {
    expect(publisher.isConnected()).toBe(false);
    await publisher.connect('amqp://localhost:5672');
    expect(amqp.connect).toHaveBeenCalledWith('amqp://localhost:5672');
    expect(mockConnection.createConfirmChannel).toHaveBeenCalled();
    expect(mockChannel.assertExchange).toHaveBeenCalledWith(DOMAIN_EVENT_EXCHANGE, 'topic', {
      durable: true,
    });
    expect(publisher.isConnected()).toBe(true);
  });

  it('throws when publishing before connecting', async () => {
    const dummyEvent = {
      eventId: 'evt-1',
      eventType: DomainEvents.USER_REGISTERED,
      timestamp: new Date().toISOString(),
      version: EVENT_VERSION,
      data: { userId: 'u1', email: 'u1@hoppy.local', username: 'u1', interests: [] },
    } as unknown as DomainEvent;
    await expect(publisher.publish(dummyEvent)).rejects.toThrow(
      'RabbitMQ publisher is not connected',
    );
  });

  it('publishes domain events with mandatory flag and persistent delivery', async () => {
    await publisher.connect('amqp://localhost:5672');

    const event = {
      eventId: 'evt-100',
      eventType: DomainEvents.USER_REGISTERED,
      timestamp: new Date().toISOString(),
      version: EVENT_VERSION,
      correlationId: 'corr-100',
      data: { userId: 'u-100', email: 'test@example.com', username: 'testuser', interests: [] },
    } as unknown as DomainEvent;

    await publisher.publish(event);

    expect(mockChannel.publish).toHaveBeenCalledWith(
      DOMAIN_EVENT_EXCHANGE,
      DomainEvents.USER_REGISTERED,
      expect.any(Buffer),
      expect.objectContaining({
        persistent: true,
        mandatory: true,
        contentType: 'application/json',
        messageId: 'evt-100',
        headers: expect.objectContaining({
          'x-correlation-id': 'corr-100',
        }),
      }),
      expect.any(Function),
    );
  });

  it('rejects publish when broker returns an error in callback', async () => {
    await publisher.connect('amqp://localhost:5672');

    (mockChannel.publish as jest.Mock).mockImplementation(
      (_exchange, _routingKey, _content, _options, callback) => {
        if (typeof callback === 'function') {
          callback(new Error('Broker nack'));
        }
        return false;
      },
    );

    const event = {
      eventId: 'evt-err',
      eventType: DomainEvents.USER_REGISTERED,
      timestamp: new Date().toISOString(),
      version: EVENT_VERSION,
      data: { userId: 'u-err', email: 'err@hoppy.local', username: 'erruser', interests: [] },
    } as unknown as DomainEvent;

    await expect(publisher.publish(event)).rejects.toThrow('Broker nack');
  });

  it('closes channel and connection cleanly on close()', async () => {
    await publisher.connect('amqp://localhost:5672');
    expect(publisher.isConnected()).toBe(true);

    await publisher.close();
    expect(mockChannel.close).toHaveBeenCalled();
    expect(mockConnection.close).toHaveBeenCalled();
    expect(publisher.isConnected()).toBe(false);
  });

  it('handles connection error and disconnect events', async () => {
    await publisher.connect('amqp://localhost:5672');
    expect(publisher.isConnected()).toBe(true);

    mockConnection.emit('error', new Error('Socket reset'));
    expect(logger.error).toHaveBeenCalledWith('RabbitMQ connection error', {
      error: 'Socket reset',
    });

    mockConnection.emit('close');
    expect(publisher.isConnected()).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith('RabbitMQ connection closed; reconnecting');
  });
});
