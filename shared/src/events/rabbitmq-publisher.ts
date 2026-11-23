import amqp, { ChannelModel, ConfirmChannel, Message } from 'amqplib';

import { getRequestContext } from '../utils/request-context';
import { getActiveTraceContext } from '../utils/tracing';

import { DOMAIN_EVENT_EXCHANGE, type DomainEvent } from './index';

export interface EventPublisherLogger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export class RabbitMQEventPublisher {
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private connecting: Promise<void> | null = null;
  private url: string | null = null;
  private closing = false;

  constructor(
    private readonly logger: EventPublisherLogger,
    private readonly reconnectDelayMs = 5000,
  ) {}

  async connect(url: string): Promise<void> {
    this.url = url;
    this.closing = false;
    await this.connectOnce();
  }

  public isConnected(): boolean {
    return Boolean(this.connection && this.channel);
  }

  async publish(event: DomainEvent): Promise<void> {
    const channel = this.channel;
    if (!channel) {
      throw new Error('RabbitMQ publisher is not connected');
    }

    const reqCtx = getRequestContext();
    const activeTrace = getActiveTraceContext();
    const traceparent = event.traceparent || activeTrace.traceparent || reqCtx?.traceparent;
    const correlationId = event.correlationId || reqCtx?.correlationId || event.eventId;
    const requestId = reqCtx?.requestId || correlationId;

    if (traceparent && !event.traceparent) {
      event.traceparent = traceparent;
    }
    if (correlationId && !event.correlationId) {
      event.correlationId = correlationId;
    }

    const messageHeaders: Record<string, unknown> = {};
    if (traceparent) messageHeaders.traceparent = traceparent;
    if (correlationId) messageHeaders['x-correlation-id'] = correlationId;
    if (requestId) messageHeaders['x-request-id'] = requestId;

    await new Promise<void>((resolve, reject) => {
      let returnedError: Error | null = null;
      const onReturn = (message: Message) => {
        if (message.properties.messageId === event.eventId) {
          returnedError = new Error(`No RabbitMQ queue is bound for ${event.eventType}`);
        }
      };
      channel.on('return', onReturn);

      try {
        channel.publish(
          DOMAIN_EVENT_EXCHANGE,
          event.eventType,
          Buffer.from(JSON.stringify(event)),
          {
            persistent: true,
            mandatory: true,
            contentType: 'application/json',
            messageId: event.eventId,
            timestamp: Date.parse(event.timestamp),
            headers: messageHeaders,
          },
          (error) => {
            channel.removeListener('return', onReturn);
            if (error) {
              reject(error);
              return;
            }
            if (returnedError) {
              reject(returnedError);
              return;
            }
            resolve();
          },
        );
      } catch (error) {
        channel.removeListener('return', onReturn);
        reject(error);
      }
    });
  }

  async close(): Promise<void> {
    this.closing = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const channel = this.channel;
    const connection = this.connection;
    this.channel = null;
    this.connection = null;

    let closeError: unknown;
    if (channel) {
      try {
        await channel.close();
      } catch (error) {
        closeError = error;
      }
    }
    if (connection) {
      try {
        await connection.close();
      } catch (error) {
        closeError ??= error;
      }
    }
    if (closeError) {
      throw closeError;
    }
  }

  private async connectOnce(): Promise<void> {
    const url = this.url;
    if (this.connection || this.connecting || this.closing || !url) {
      return this.connecting ?? Promise.resolve();
    }

    this.connecting = this.openConnection(url);
    try {
      await this.connecting;
    } finally {
      this.connecting = null;
    }
  }

  private async openConnection(url: string): Promise<void> {
    let connection: ChannelModel | null = null;
    let channel: ConfirmChannel | null = null;
    try {
      connection = await amqp.connect(url);
      channel = await connection.createConfirmChannel();
      await channel.assertExchange(DOMAIN_EVENT_EXCHANGE, 'topic', { durable: true });

      if (this.closing) {
        await channel.close();
        await connection.close();
        return;
      }

      const activeConnection = connection;
      const activeChannel = channel;
      this.connection = activeConnection;
      this.channel = activeChannel;
      activeConnection.on('error', (error: Error) => {
        this.logger.error('RabbitMQ connection error', { error: error.message });
      });
      activeConnection.on('close', () => this.handleDisconnect(activeConnection));
      activeChannel.on('close', () => {
        if (this.closing) {
          return;
        }
        this.handleDisconnect(activeConnection);
        activeConnection.close().catch((error: Error) => {
          this.logger.warn('Failed to close RabbitMQ connection after channel close', {
            error: error.message,
          });
        });
      });
      this.logger.info('Connected to RabbitMQ', { exchange: DOMAIN_EVENT_EXCHANGE });
    } catch (error) {
      this.logger.error('Failed to connect to RabbitMQ', {
        error: error instanceof Error ? error.message : String(error),
      });
      if (channel) {
        await channel.close().catch((closeError: Error) => {
          this.logger.warn('Failed to close RabbitMQ channel after connection error', {
            error: closeError.message,
          });
        });
      }
      if (connection) {
        await connection.close().catch((closeError: Error) => {
          this.logger.warn('Failed to close RabbitMQ connection after connection error', {
            error: closeError.message,
          });
        });
      }
      this.scheduleReconnect();
      throw error;
    }
  }

  private handleDisconnect(connection: ChannelModel | null): void {
    if (connection && this.connection !== connection) {
      return;
    }
    this.channel = null;
    this.connection = null;
    if (!this.closing) {
      this.logger.warn('RabbitMQ connection closed; reconnecting');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closing || this.reconnectTimer || !this.url) {
      return;
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectOnce().catch((error: Error) => {
        this.logger.error('RabbitMQ reconnect attempt failed', { error: error.message });
      });
    }, this.reconnectDelayMs);
  }
}
