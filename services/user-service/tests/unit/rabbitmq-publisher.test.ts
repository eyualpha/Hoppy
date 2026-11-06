import { EventEmitter } from 'events';

import amqp, { ChannelModel, ConfirmChannel } from 'amqplib';

import { DOMAIN_EVENT_EXCHANGE, DOMAIN_EVENT_FIXTURES, RabbitMQEventPublisher } from '@hoppy/shared';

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

  function makeConnection() {
    const channel = new EventEmitter() as ConfirmChannel;
    channel.assertExchange = jest.fn().mockResolvedValue({});
    channel.publish = jest.fn(
      (
        _exchange: string,
        _routingKey: string,
        _content: Buffer,
        _options: object | undefined,
        callback?: (error?: Error | null) => void,
      ) => {
        callback?.(null);
        return true;
      },
    );
    channel.close = jest.fn().mockResolvedValue(undefined);

    const connection = new EventEmitter() as ChannelModel;
    connection.createConfirmChannel = jest.fn().mockResolvedValue(channel);
    connection.close = jest.fn().mockResolvedValue(undefined);
    return { connection, channel };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('asserts the durable topic exchange and publishes persistent confirmed JSON', async () => {
    const { connection, channel } = makeConnection();
    jest.mocked(amqp.connect).mockResolvedValue(connection);
    const publisher = new RabbitMQEventPublisher(logger);

    await publisher.connect('amqp://localhost');
    await publisher.publish(DOMAIN_EVENT_FIXTURES[0]);

    expect(channel.assertExchange).toHaveBeenCalledWith(DOMAIN_EVENT_EXCHANGE, 'topic', {
      durable: true,
    });
    const [exchange, routingKey, content, options] = jest.mocked(channel.publish).mock.calls[0];
    expect(exchange).toBe(DOMAIN_EVENT_EXCHANGE);
    expect(routingKey).toBe('user.registered');
    expect(JSON.parse(content.toString())).toEqual(DOMAIN_EVENT_FIXTURES[0]);
    expect(options).toEqual(
      expect.objectContaining({
        persistent: true,
        mandatory: true,
        contentType: 'application/json',
        messageId: DOMAIN_EVENT_FIXTURES[0].eventId,
      }),
    );

    await publisher.close();
  });

  it('does not mark an unroutable returned message as delivered', async () => {
    const { connection, channel } = makeConnection();
    const event = DOMAIN_EVENT_FIXTURES[0];
    channel.publish = jest.fn(
      (
        _exchange: string,
        _routingKey: string,
        _content: Buffer,
        _options: object | undefined,
        callback?: (error?: Error | null) => void,
      ) => {
        channel.emit('return', { properties: { messageId: event.eventId } });
        callback?.();
        return true;
      },
    );
    jest.mocked(amqp.connect).mockResolvedValue(connection);
    const publisher = new RabbitMQEventPublisher(logger);

    await publisher.connect('amqp://localhost');
    await expect(publisher.publish(event)).rejects.toThrow(
      'No RabbitMQ queue is bound for user.registered',
    );

    await publisher.close();
  });

  it('reconnects after the broker connection closes', async () => {
    jest.useFakeTimers();
    const first = makeConnection();
    const second = makeConnection();
    jest
      .mocked(amqp.connect)
      .mockResolvedValueOnce(first.connection)
      .mockResolvedValueOnce(second.connection);
    const publisher = new RabbitMQEventPublisher(logger, 100);

    await publisher.connect('amqp://localhost');
    first.connection.emit('close');
    await jest.advanceTimersByTimeAsync(100);

    expect(amqp.connect).toHaveBeenCalledTimes(2);
    expect(second.channel.assertExchange).toHaveBeenCalledWith(
      DOMAIN_EVENT_EXCHANGE,
      'topic',
      { durable: true },
    );

    await publisher.close();
    jest.useRealTimers();
  });

  it('closes both the channel and connection on shutdown', async () => {
    jest.useFakeTimers();
    const { connection, channel } = makeConnection();
    jest.mocked(amqp.connect).mockResolvedValue(connection);
    const publisher = new RabbitMQEventPublisher(logger, 100);

    await publisher.connect('amqp://localhost');
    await publisher.close();

    expect(channel.close).toHaveBeenCalled();
    expect(connection.close).toHaveBeenCalled();
    expect(amqp.connect).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('cancels a scheduled reconnect during shutdown', async () => {
    jest.useFakeTimers();
    const { connection } = makeConnection();
    jest.mocked(amqp.connect).mockResolvedValue(connection);
    const publisher = new RabbitMQEventPublisher(logger, 100);

    await publisher.connect('amqp://localhost');
    connection.emit('close');
    await publisher.close();
    await jest.advanceTimersByTimeAsync(100);

    expect(amqp.connect).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
