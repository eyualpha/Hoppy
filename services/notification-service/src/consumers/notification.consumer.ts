import { ConsumerLogger, RabbitMQConsumer, RabbitMQConsumerOptions } from '@hoppy/shared';
import { ConsumeMessage } from 'amqplib';

import { EmailChannel } from '../channels/email.channel';
import { EventApiClient, IEventApiClient } from '../clients/event-api.client';
import { Notification } from '../models/Notification';

export interface NotificationConsumerConfig {
  queueName?: string;
  exchange?: string;
  dlxExchange?: string;
  dlqName?: string;
  secondaryDlqName?: string;
  maxRetries?: number;
  retryDelayMs?: number;
  prefetch?: number;
  logger?: ConsumerLogger;
  emailChannel?: EmailChannel;
  eventApiClient?: IEventApiClient;
}

const defaultLogger: ConsumerLogger = {
  // eslint-disable-next-line no-console
  info: (msg, ctx) => console.log(`[NotificationConsumer] INFO: ${msg}`, ctx || ''),
  // eslint-disable-next-line no-console
  warn: (msg, ctx) => console.warn(`[NotificationConsumer] WARN: ${msg}`, ctx || ''),
  // eslint-disable-next-line no-console
  error: (msg, ctx) => console.error(`[NotificationConsumer] ERROR: ${msg}`, ctx || ''),
};

export class NotificationConsumer {
  private consumer: RabbitMQConsumer;
  private readonly logger: ConsumerLogger;
  private readonly emailChannel: EmailChannel;
  private readonly eventApiClient: IEventApiClient;

  // Hook for simulating errors in unit/chaos tests
  private failureHook?: (routingKey: string, payload: unknown, retryCount: number) => Promise<void>;

  constructor(config?: NotificationConsumerConfig) {
    this.logger = config?.logger || defaultLogger;
    this.emailChannel = config?.emailChannel ?? new EmailChannel();
    this.eventApiClient = config?.eventApiClient ?? new EventApiClient();

    const options: RabbitMQConsumerOptions = {
      queueName: config?.queueName || 'notification_events_q',
      exchange: config?.exchange || 'hoppy_topic_exchange',
      bindings: ['event.*', 'user.registered'],
      dlxExchange: config?.dlxExchange || 'hoppy_dlx',
      dlqName: config?.dlqName || 'dead_letter_q',
      secondaryDlqName: config?.secondaryDlqName ?? 'notification_dlq',
      maxRetries: config?.maxRetries ?? 3,
      retryDelayMs: config?.retryDelayMs ?? 1000,
      prefetch: config?.prefetch ?? 10,
    };

    this.consumer = new RabbitMQConsumer(this.logger, options);
    this.consumer.registerHandler((content, msg) => this.processMessage(content, msg));
  }

  get underlyingConsumer(): RabbitMQConsumer {
    return this.consumer;
  }

  public isConnected(): boolean {
    return this.consumer.isConnected();
  }

  get underlyingEmailChannel(): EmailChannel {
    return this.emailChannel;
  }

  get underlyingEventApiClient(): IEventApiClient {
    return this.eventApiClient;
  }

  setFailureHook(
    hook?: (routingKey: string, payload: unknown, retryCount: number) => Promise<void>,
  ): void {
    this.failureHook = hook;
  }

  async connect(rabbitUrl: string): Promise<void> {
    await this.consumer.connect(rabbitUrl);
  }

  async start(): Promise<void> {
    await this.consumer.start();
  }

  async close(): Promise<void> {
    await this.consumer.close();
  }

  async replayDeadLetters(options?: {
    fromQueue?: string;
    targetQueue?: string;
    maxMessages?: number;
  }): Promise<{ replayedCount: number; errors: string[] }> {
    return this.consumer.replayDeadLetters(options);
  }

  async processMessage(content: unknown, msg: ConsumeMessage): Promise<void> {
    const routingKey = msg.fields.routingKey;
    const headers = msg.properties.headers || {};
    const retryCount = Number(headers['x-retry-count'] || 0);

    // Chaos / test injection hook
    if (this.failureHook) {
      await this.failureHook(routingKey, content, retryCount);
    }

    const payload = content as {
      eventId?: string;
      eventType?: string;
      data?: Record<string, unknown>;
    };

    const data = payload?.data || {};

    if (routingKey === 'event.cancelled') {
      const eventId = (data.eventId || payload.eventId) as string;
      const organizerId = (data.organizerId || 'unknown_organizer') as string;
      const reason = (data.reason || 'None provided') as string;

      // Recipient discovery: Resolve active RSVP holders via agreed event contract or service API
      let activeAttendees: Array<{ userId: string; status: string }> = [];

      if (Array.isArray(data.attendees) && data.attendees.length > 0) {
        // Enriched domain event contract provides attendees directly
        activeAttendees = (data.attendees as Array<{ userId: string; status: string }>).filter(
          (a) => a.status === 'GOING' || a.status === 'MAYBE',
        );
      } else {
        // Query Event Service REST API (never another service's database directly)
        try {
          const apiAttendees = await this.eventApiClient.getActiveRsvps(eventId);
          activeAttendees = apiAttendees;
        } catch (apiError) {
          this.logger.error(
            `Failed to query active RSVPs from Event Service API for event ${eventId}: ${(apiError as Error).message}`,
            { eventId },
          );
          throw apiError; // Bubble up to trigger bounded retry & DLQ
        }
      }

      // Notify active RSVP holders (REQ-NOTIF-001)
      for (const attendee of activeAttendees) {
        const existingAttendeeNotif = await Notification.findOne({
          userId: attendee.userId,
          type: 'EVENT_CANCELLED',
          'metadata.eventId': eventId,
        });

        if (!existingAttendeeNotif) {
          await Notification.create({
            userId: attendee.userId,
            type: 'EVENT_CANCELLED',
            title: 'Event Cancelled',
            message: `The event you RSVP'd to was marked as cancelled. Reason: ${reason}`,
            metadata: {
              eventId,
              reason,
              rsvpStatus: attendee.status,
              role: 'attendee',
            },
          });

          this.logger.info(
            `Persisted EVENT_CANCELLED notification for attendee ${attendee.userId}`,
            {
              eventId,
              userId: attendee.userId,
            },
          );
        }
      }

      // Organizer notification (Phase 3 sample compatibility & confirmation)
      const existingOrganizerNotif = await Notification.findOne({
        userId: organizerId,
        type: 'EVENT_CANCELLED',
        'metadata.eventId': eventId,
      });

      if (!existingOrganizerNotif) {
        await Notification.create({
          userId: organizerId,
          type: 'EVENT_CANCELLED',
          title: 'Event Cancelled',
          message: `Your event was marked as cancelled. Reason: ${reason}`,
          metadata: { eventId, reason },
        });

        this.logger.info(`Persisted EVENT_CANCELLED notification for organizer ${organizerId}`, {
          eventId,
          userId: organizerId,
        });
      }
    } else if (routingKey === 'user.registered') {
      const userId = (data.userId || 'unknown_user') as string;
      const username = (data.username || 'Friend') as string;
      const email = (data.email || '') as string;
      const interests = Array.isArray(data.interests) ? (data.interests as string[]) : [];

      // Idempotency: In-app notification creation
      let notif = await Notification.findOne({
        userId,
        type: 'WELCOME',
      });

      if (!notif) {
        const interestText = interests.length > 0 ? interests.join(', ') : 'trending hobbies';

        notif = await Notification.create({
          userId,
          type: 'WELCOME',
          title: 'Welcome to Hoppy! 🐇',
          message: `Explore hobbies matching your interests: ${interestText}`,
          metadata: { userId },
        });

        this.logger.info(`Persisted WELCOME in-app notification for user ${userId}`, { userId });
      }

      // Transactional email dispatch with bounded retry/DLQ error propagation
      if (email) {
        const emailAlreadySent = Boolean(
          notif.metadata && (notif.metadata as Record<string, unknown>).emailSent,
        );

        if (!emailAlreadySent) {
          try {
            await this.emailChannel.sendWelcomeEmail({
              username,
              email,
              interests,
            });

            await Notification.updateOne(
              { _id: notif._id },
              { $set: { 'metadata.emailSent': true, 'metadata.email': email } },
            );

            this.logger.info(`Dispatched welcome HTML email to ${email} for user ${userId}`, {
              userId,
              email,
            });
          } catch (emailError) {
            this.logger.error(
              `Failed to send welcome email to ${email} for user ${userId}: ${(emailError as Error).message}`,
              { userId, email },
            );
            // Re-throw to trigger bounded consumer retry with backoff and eventual DLQ
            throw emailError;
          }
        } else {
          this.logger.info(
            `Welcome email already dispatched for user ${userId}. Skipping duplicate email.`,
            { userId, email },
          );
        }
      }
    } else {
      this.logger.info(`Acknowledged notification event with routing key: ${routingKey}.`, {
        routingKey,
      });
    }
  }
}
