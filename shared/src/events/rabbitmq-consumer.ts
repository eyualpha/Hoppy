import amqp, { Channel, ChannelModel, ConsumeMessage } from 'amqplib';

import { runWithRequestContext } from '../utils/request-context';
import { extractCarrierContext, getActiveTraceContext, runInSpan } from '../utils/tracing';

import { DOMAIN_EVENT_EXCHANGE } from './index';

export const DEFAULT_DLX_EXCHANGE = 'hoppy_dlx';
export const DEFAULT_PRIMARY_DLQ = 'dead_letter_q';
export const DEFAULT_SERVICE_DLQ = 'notification_dlq';

export interface ConsumerLogger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface RabbitMQConsumerOptions {
  queueName: string;
  exchange?: string;
  bindings?: string[];
  dlxExchange?: string;
  dlqName?: string;
  secondaryDlqName?: string;
  retryExchange?: string;
  retryQueue?: string;
  maxRetries?: number;
  prefetch?: number;
  retryDelayMs?: number;
  backoffMultiplier?: number;
  maxRetryDelayMs?: number;
}

export type EventHandler<T = unknown> = (content: T, rawMessage: ConsumeMessage) => Promise<void>;

export class RabbitMQConsumer {
  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;
  private consumerTag: string | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private connecting: Promise<void> | null = null;
  private url: string | null = null;
  private closing = false;
  private handler: EventHandler | null = null;

  readonly queueName: string;
  readonly exchange: string;
  readonly bindings: string[];
  readonly dlxExchange: string;
  readonly dlqName: string;
  readonly secondaryDlqName?: string;
  readonly retryExchange: string;
  readonly retryQueue: string;
  readonly maxRetries: number;
  readonly prefetch: number;
  readonly retryDelayMs: number;
  readonly backoffMultiplier: number;
  readonly maxRetryDelayMs: number;

  constructor(
    private readonly logger: ConsumerLogger,
    options: RabbitMQConsumerOptions,
  ) {
    this.queueName = options.queueName;
    this.exchange = options.exchange || DOMAIN_EVENT_EXCHANGE;
    this.bindings = options.bindings || [];
    this.dlxExchange = options.dlxExchange || DEFAULT_DLX_EXCHANGE;
    this.dlqName = options.dlqName || DEFAULT_PRIMARY_DLQ;
    this.secondaryDlqName = options.secondaryDlqName;
    this.retryExchange = options.retryExchange || `${options.queueName}.retry`;
    this.retryQueue = options.retryQueue || `${options.queueName}.retry`;
    this.maxRetries = options.maxRetries ?? 3;
    this.prefetch = options.prefetch ?? 10;
    this.retryDelayMs = options.retryDelayMs ?? 1000;
    this.backoffMultiplier = options.backoffMultiplier ?? 2;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30000;
  }

  registerHandler<T = unknown>(handler: EventHandler<T>): void {
    this.handler = handler as EventHandler;
  }

  async connect(url: string): Promise<void> {
    this.url = url;
    this.closing = false;
    await this.connectOnce();
  }

  public isConnected(): boolean {
    return Boolean(this.connection && this.channel);
  }

  /**
   * Allows injecting an existing channel (useful for testing and in-process setup).
   */
  async setChannel(channel: Channel): Promise<void> {
    this.channel = channel;
    await this.setupTopology(channel);
  }

  async start(): Promise<void> {
    const channel = this.channel;
    if (!channel) {
      throw new Error('Cannot start consumer: channel is not connected');
    }

    const { consumerTag } = await channel.consume(
      this.queueName,
      (msg) => {
        void this.handleMessage(msg);
      },
      { noAck: false },
    );

    this.consumerTag = consumerTag;
    this.logger.info(`Consumer subscribed to queue ${this.queueName}`, {
      queue: this.queueName,
      bindings: this.bindings,
      prefetch: this.prefetch,
      maxRetries: this.maxRetries,
    });
  }

  async handleMessage(msg: ConsumeMessage | null): Promise<void> {
    if (!msg) {
      return;
    }

    const channel = this.channel;
    if (!channel) {
      this.logger.error('Received message but channel is not active');
      return;
    }

    const headers = { ...(msg.properties.headers || {}) };
    const retryCount =
      typeof headers['x-retry-count'] === 'number'
        ? headers['x-retry-count']
        : Number(headers['x-retry-count'] || 0);

    const originalRoutingKey =
      (headers['x-original-routing-key'] as string) || msg.fields.routingKey;
    const originalExchange =
      (headers['x-original-exchange'] as string) || msg.fields.exchange || this.exchange;

    let parsedContent: unknown;
    try {
      parsedContent = JSON.parse(msg.content.toString());
    } catch (parseError) {
      const err = parseError instanceof Error ? parseError : new Error(String(parseError));
      this.logger.error('Message payload is not valid JSON. Dead-lettering poison pill.', {
        error: err.message,
        messageId: msg.properties.messageId,
      });
      await this.deadLetter(msg, err, retryCount, originalExchange, originalRoutingKey);
      return;
    }

    const traceparent =
      (headers['traceparent'] as string) ||
      (parsedContent as { traceparent?: string })?.traceparent;
    const correlationId =
      (headers['x-correlation-id'] as string) ||
      (parsedContent as { correlationId?: string })?.correlationId ||
      msg.properties.messageId ||
      '';
    const requestId = (headers['x-request-id'] as string) || correlationId;

    let traceId: string | undefined;
    let spanId: string | undefined;
    if (typeof traceparent === 'string' && traceparent.startsWith('00-')) {
      const parts = traceparent.split('-');
      traceId = parts[1];
      spanId = parts[2];
    }

    const contextData = {
      correlationId,
      requestId,
      traceId,
      spanId,
      traceparent,
    };

    try {
      if (!this.handler) {
        throw new Error(`No message handler registered for queue ${this.queueName}`);
      }

      const carrier: Record<string, string> = {};
      if (traceparent) {
        carrier['traceparent'] = traceparent;
      }
      const parentCtx = extractCarrierContext(carrier);

      await runInSpan(
        'rabbitmq-consumer',
        `consume ${msg.fields.routingKey}`,
        async () => {
          const activeTrace = getActiveTraceContext();
          const activeContextData = {
            ...contextData,
            traceId: activeTrace.traceId || traceId,
            spanId: activeTrace.spanId || spanId,
            traceparent: activeTrace.traceparent || traceparent,
          };
          await runWithRequestContext(activeContextData, async () => {
            await this.handler!(parsedContent, msg);
          });
        },
        parentCtx,
      );
      channel.ack(msg);
      this.logger.info('Message processed and acknowledged successfully', {
        messageId: msg.properties.messageId,
        routingKey: msg.fields.routingKey,
        retryCount,
        traceId,
        spanId,
        correlationId,
      });
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error('Error encountered while processing message', {
        error: err.message,
        stack: err.stack,
        messageId: msg.properties.messageId,
        routingKey: msg.fields.routingKey,
        retryCount,
      });

      if (retryCount >= this.maxRetries) {
        this.logger.warn(
          `Max retries (${this.maxRetries}) reached. Dead-lettering to ${this.dlxExchange}.`,
          {
            messageId: msg.properties.messageId,
            routingKey: originalRoutingKey,
            retryCount,
          },
        );
        await this.deadLetter(msg, err, retryCount, originalExchange, originalRoutingKey);
      } else {
        await this.retry(msg, err, retryCount, originalExchange, originalRoutingKey);
      }
    }
  }

  private async retry(
    msg: ConsumeMessage,
    err: Error,
    currentRetryCount: number,
    originalExchange: string,
    originalRoutingKey: string,
  ): Promise<void> {
    const channel = this.channel;
    if (!channel) return;

    const nextRetryCount = currentRetryCount + 1;
    const delay = Math.min(
      this.retryDelayMs * Math.pow(this.backoffMultiplier, currentRetryCount),
      this.maxRetryDelayMs,
    );

    const originalHeaders = msg.properties.headers || {};
    const updatedHeaders = {
      ...originalHeaders,
      'x-retry-count': nextRetryCount,
      'x-original-routing-key': originalRoutingKey,
      'x-original-exchange': originalExchange,
      'x-last-error': err.message,
      'x-last-error-timestamp': new Date().toISOString(),
    };

    // Route exclusively to dedicated retry queue with TTL backoff
    // Never re-publishes to hoppy_topic_exchange, preventing duplicate subscriber broadcast
    channel.publish(this.retryExchange, this.queueName, msg.content, {
      ...msg.properties,
      headers: updatedHeaders,
      persistent: true,
      expiration: String(delay),
    });

    // Safely acknowledge original message from the consumer queue
    channel.ack(msg);

    this.logger.info(
      `Message routed to retry queue (${nextRetryCount}/${this.maxRetries}) with ${delay}ms backoff`,
      {
        messageId: msg.properties.messageId,
        retryCount: nextRetryCount,
        delayMs: delay,
      },
    );
  }

  private async deadLetter(
    msg: ConsumeMessage,
    err: Error,
    retryCount: number,
    originalExchange: string,
    originalRoutingKey: string,
  ): Promise<void> {
    const channel = this.channel;
    if (!channel) return;

    const originalHeaders = msg.properties.headers || {};
    const poisonHeaders = {
      ...originalHeaders,
      'x-retry-count': retryCount,
      'x-death-reason': 'max-retries-exceeded',
      'x-original-routing-key': originalRoutingKey,
      'x-original-exchange': originalExchange,
      'x-error-message': err.message,
      'x-error-stack': err.stack,
      'x-failed-at': new Date().toISOString(),
    };

    // Dead-letter through hoppy_dlx fanout exchange
    channel.publish(this.dlxExchange, originalRoutingKey, msg.content, {
      ...msg.properties,
      headers: poisonHeaders,
      persistent: true,
    });

    // Acknowledge from consumer queue after guaranteed DLX persistence
    channel.ack(msg);

    this.logger.warn(`Poison message safely transferred to DLX ${this.dlxExchange}`, {
      messageId: msg.properties.messageId,
      retryCount,
      error: err.message,
    });
  }

  /**
   * Replays dead-lettered messages from a DLQ back into the target consumer queue.
   * Resets retry history and strips transient error headers while adding replay audit metadata.
   */
  async replayDeadLetters(options?: {
    fromQueue?: string;
    targetQueue?: string;
    maxMessages?: number;
  }): Promise<{ replayedCount: number; errors: string[] }> {
    const channel = this.channel;
    if (!channel) {
      throw new Error('Consumer channel is not active');
    }

    const fromQueue = options?.fromQueue || this.dlqName;
    const targetQueue = options?.targetQueue || this.queueName;
    const maxMessages = options?.maxMessages ?? 100;

    let replayedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < maxMessages; i++) {
      const msg = await channel.get(fromQueue, { noAck: false });
      if (!msg) {
        break;
      }

      try {
        const headers = { ...(msg.properties.headers || {}) };
        delete headers['x-death-reason'];
        delete headers['x-error-message'];
        delete headers['x-error-stack'];
        delete headers['x-last-error'];
        delete headers['x-last-error-timestamp'];
        headers['x-retry-count'] = 0;
        headers['x-replayed-at'] = new Date().toISOString();
        headers['x-replayed-from'] = fromQueue;

        // Deliver directly to the target consumer queue via default direct exchange ""
        channel.publish('', targetQueue, msg.content, {
          ...msg.properties,
          headers,
          persistent: true,
        });

        channel.ack(msg);
        replayedCount++;
      } catch (replayErr) {
        channel.nack(msg, false, true); // requeue if delivery fails
        errors.push(replayErr instanceof Error ? replayErr.message : String(replayErr));
        break;
      }
    }

    this.logger.info(`Replay operation completed from ${fromQueue} to ${targetQueue}`, {
      replayedCount,
      errorCount: errors.length,
    });

    return { replayedCount, errors };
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

    if (channel && this.consumerTag) {
      try {
        await channel.cancel(this.consumerTag);
      } catch (err) {
        this.logger.warn('Error cancelling consumer tag', { error: String(err) });
      }
    }

    if (channel) {
      try {
        await channel.close();
      } catch (err) {
        this.logger.warn('Error closing consumer channel', { error: String(err) });
      }
    }

    if (connection) {
      try {
        await connection.close();
      } catch (err) {
        this.logger.warn('Error closing consumer connection', { error: String(err) });
      }
    }
  }

  private async setupTopology(channel: Channel): Promise<void> {
    // 1. Assert domain topic exchange
    await channel.assertExchange(this.exchange, 'topic', { durable: true });

    // 2. Assert Dead Letter Exchange (fanout to send to all registered DLQs)
    await channel.assertExchange(this.dlxExchange, 'fanout', { durable: true });

    // 3. Assert Primary Dead Letter Queue & bind to DLX
    await channel.assertQueue(this.dlqName, { durable: true });
    await channel.bindQueue(this.dlqName, this.dlxExchange, '');

    // 4. If secondary / service-specific DLQ is configured, assert and bind it too
    if (this.secondaryDlqName) {
      await channel.assertQueue(this.secondaryDlqName, { durable: true });
      await channel.bindQueue(this.secondaryDlqName, this.dlxExchange, '');
    }

    // 5. Assert Isolated Retry Direct Exchange & Retry Queue with TTL and Dead-Letter forwarding
    await channel.assertExchange(this.retryExchange, 'direct', { durable: true });
    await channel.assertQueue(this.retryQueue, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': '',
        'x-dead-letter-routing-key': this.queueName,
      },
    });
    await channel.bindQueue(this.retryQueue, this.retryExchange, this.queueName);

    // 6. Assert Main Consumer Queue with DLX settings & priority support
    await channel.assertQueue(this.queueName, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': this.dlxExchange,
        'x-max-priority': 10,
      },
    });

    // 7. Bind patterns from domain exchange to consumer queue
    for (const binding of this.bindings) {
      await channel.bindQueue(this.queueName, this.exchange, binding);
    }

    // 8. Configure prefetch flow control
    await channel.prefetch(this.prefetch);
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
    let channel: Channel | null = null;

    try {
      connection = await amqp.connect(url);
      channel = await connection.createChannel();

      await this.setupTopology(channel);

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
        this.logger.error('RabbitMQ consumer connection error', { error: error.message });
      });

      activeConnection.on('close', () => this.handleDisconnect(activeConnection));

      activeChannel.on('close', () => {
        if (this.closing) return;
        this.handleDisconnect(activeConnection);
        activeConnection.close().catch((err: Error) => {
          this.logger.warn('Failed to close connection after consumer channel close', {
            error: err.message,
          });
        });
      });

      this.logger.info('Connected consumer to RabbitMQ', {
        queue: this.queueName,
        exchange: this.exchange,
      });

      if (this.handler) {
        await this.start();
      }
    } catch (error) {
      this.logger.error('Failed to establish RabbitMQ consumer connection', {
        error: error instanceof Error ? error.message : String(error),
      });

      if (channel) {
        await channel.close().catch((closeErr: Error) => {
          this.logger.warn('Failed to close channel on connection error', {
            error: closeErr.message,
          });
        });
      }

      if (connection) {
        await connection.close().catch((closeErr: Error) => {
          this.logger.warn('Failed to close connection on connection error', {
            error: closeErr.message,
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
      this.logger.warn('RabbitMQ consumer connection closed; scheduling reconnect');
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
        this.logger.error('RabbitMQ consumer reconnect attempt failed', { error: error.message });
      });
    }, 5000);
  }
}
