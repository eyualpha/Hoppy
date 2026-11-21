import { EventEmitter } from 'events';

import { Channel, ChannelModel, ConsumeMessage } from 'amqplib';

import { EmailChannel } from '../../src/channels/email.channel';
import { IEventApiClient } from '../../src/clients/event-api.client';
import { NotificationConsumer } from '../../src/consumers/notification.consumer';
import { Notification } from '../../src/models/Notification';
import {
  renderWelcomeEmailHtml,
  renderWelcomeEmailText,
} from '../../src/templates/welcome.template';

jest.mock('../../src/models/Notification', () => ({
  Notification: {
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateMany: jest.fn(),
    updateOne: jest.fn(),
    countDocuments: jest.fn(),
  },
}));

describe('Notification Service — Welcome Emails & RSVP Cancellation (HOPPY-19)', () => {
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
    channel.consume = jest.fn().mockResolvedValue({ consumerTag: 'notif-tag-test' });
    channel.cancel = jest.fn().mockResolvedValue(undefined);
    channel.ack = jest.fn();
    channel.nack = jest.fn();
    channel.publish = jest.fn().mockReturnValue(true);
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
        consumerTag: 'notif-tag-test',
      },
      properties: {
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        headers: { 'x-retry-count': retryCount },
        deliveryMode: 2,
        priority: 0,
        correlationId: 'test-corr-id',
        replyTo: undefined,
        expiration: undefined,
        messageId: 'test-msg-id',
        timestamp: Date.now(),
        type: undefined,
        userId: undefined,
        appId: 'test-suite',
        clusterId: undefined,
      },
      content: Buffer.from(JSON.stringify(payload)),
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. HTML Welcome Email & In-App Notification (user.registered)', () => {
    it('renders HTML welcome email with personalized tags and dispatches via SMTP', async () => {
      const { channel } = createMockChannel();
      const mockSendMail = jest.fn().mockResolvedValue({ messageId: 'smtp-msg-1' });
      const mockTransporter = {
        sendMail: mockSendMail,
      } as unknown as import('nodemailer').Transporter;
      const emailChannel = new EmailChannel({ transporter: mockTransporter });

      const consumer = new NotificationConsumer({ logger, emailChannel });
      await consumer.underlyingConsumer.setChannel(channel);

      const createdDoc = {
        _id: 'notif-mongo-id-1',
        userId: 'user-abc-123',
        type: 'WELCOME',
        metadata: { userId: 'user-abc-123' },
      };
      (Notification.findOne as jest.Mock).mockResolvedValue(null);
      (Notification.create as jest.Mock).mockResolvedValue(createdDoc);
      (Notification.updateOne as jest.Mock).mockResolvedValue({ modifiedCount: 1 });

      const msg = createMockMessage('user.registered', {
        eventId: 'event-uuid-reg',
        eventType: 'user.registered',
        data: {
          userId: 'user-abc-123',
          email: 'alice@example.com',
          username: 'alice_w',
          interests: ['pottery', 'gardening'],
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      // Verify in-app notification creation
      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'user-abc-123',
        type: 'WELCOME',
        title: 'Welcome to Hoppy! 🐇',
        message: 'Explore hobbies matching your interests: pottery, gardening',
        metadata: { userId: 'user-abc-123' },
      });

      // Verify SMTP dispatch
      expect(mockSendMail).toHaveBeenCalledTimes(1);
      const emailCallArgs = mockSendMail.mock.calls[0][0];
      expect(emailCallArgs.to).toBe('alice@example.com');
      expect(emailCallArgs.subject).toContain('Welcome to Hoppy, alice_w!');
      expect(emailCallArgs.html).toContain('Welcome to Hoppy! 🐇');
      expect(emailCallArgs.html).toContain('alice_w');
      expect(emailCallArgs.html).toContain('#pottery');
      expect(emailCallArgs.html).toContain('#gardening');
      expect(emailCallArgs.text).toContain('pottery, gardening');

      // Verify metadata updated to record email dispatch
      expect(Notification.updateOne).toHaveBeenCalledWith(
        { _id: 'notif-mongo-id-1' },
        { $set: { 'metadata.emailSent': true, 'metadata.email': 'alice@example.com' } },
      );

      // Message should be acknowledged
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it('idempotency: does not duplicate in-app notification or email when redelivered', async () => {
      const { channel } = createMockChannel();
      const mockSendMail = jest.fn();
      const mockTransporter = {
        sendMail: mockSendMail,
      } as unknown as import('nodemailer').Transporter;
      const emailChannel = new EmailChannel({ transporter: mockTransporter });

      const consumer = new NotificationConsumer({ logger, emailChannel });
      await consumer.underlyingConsumer.setChannel(channel);

      // Existing document with emailSent = true
      (Notification.findOne as jest.Mock).mockResolvedValue({
        _id: 'existing-id',
        userId: 'user-abc-123',
        type: 'WELCOME',
        metadata: { userId: 'user-abc-123', emailSent: true },
      });

      const msg = createMockMessage('user.registered', {
        eventId: 'event-uuid-reg',
        eventType: 'user.registered',
        data: {
          userId: 'user-abc-123',
          email: 'alice@example.com',
          username: 'alice_w',
          interests: ['pottery'],
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(Notification.create).not.toHaveBeenCalled();
      expect(mockSendMail).not.toHaveBeenCalled();
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it('handles SMTP failures with bounded retry and does not duplicate in-app notification on retry', async () => {
      const { channel } = createMockChannel();
      const smtpError = new Error('SMTP Connection timeout');
      const mockSendMail = jest.fn().mockRejectedValue(smtpError);
      const mockTransporter = {
        sendMail: mockSendMail,
      } as unknown as import('nodemailer').Transporter;
      const emailChannel = new EmailChannel({ transporter: mockTransporter });

      const consumer = new NotificationConsumer({ logger, emailChannel });
      await consumer.underlyingConsumer.setChannel(channel);

      // First attempt: in-app notification created, but SMTP fails
      const createdDoc = {
        _id: 'notif-id-1',
        userId: 'user-bob',
        type: 'WELCOME',
        metadata: { userId: 'user-bob' },
      };
      (Notification.findOne as jest.Mock).mockResolvedValue(null);
      (Notification.create as jest.Mock).mockResolvedValue(createdDoc);

      const msg = createMockMessage(
        'user.registered',
        {
          eventId: 'reg-bob',
          eventType: 'user.registered',
          data: {
            userId: 'user-bob',
            email: 'bob@example.com',
            username: 'bob',
            interests: ['coding'],
          },
        },
        0, // Attempt 0 (retry count 0)
      );

      await consumer.underlyingConsumer.handleMessage(msg);

      // Should have created in-app notification
      expect(Notification.create).toHaveBeenCalledTimes(1);

      // Channel should NOT ack the message directly; it should hand off to isolated retry queue
      expect(channel.publish).toHaveBeenCalledWith(
        'notification_events_q.retry',
        'notification_events_q',
        expect.any(Buffer),
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-retry-count': 1 }),
        }),
      );
      expect(channel.ack).toHaveBeenCalledWith(msg);

      // ─── RETRY ATTEMPT 1: In-app notification already exists, retry SMTP ───
      jest.clearAllMocks();

      // Now Notification.findOne returns the existing doc (without emailSent)
      (Notification.findOne as jest.Mock).mockResolvedValue(createdDoc);
      // Now SMTP recovers!
      mockSendMail.mockResolvedValueOnce({ messageId: 'smtp-success-2' });

      const retryMsg = createMockMessage(
        'user.registered',
        {
          eventId: 'reg-bob',
          eventType: 'user.registered',
          data: {
            userId: 'user-bob',
            email: 'bob@example.com',
            username: 'bob',
            interests: ['coding'],
          },
        },
        1, // Retry count 1
      );

      await consumer.underlyingConsumer.handleMessage(retryMsg);

      // Notification.create must NOT be called again (idempotent!)
      expect(Notification.create).not.toHaveBeenCalled();
      // SMTP was retried and succeeded
      expect(mockSendMail).toHaveBeenCalledTimes(1);
      // Metadata updated
      expect(Notification.updateOne).toHaveBeenCalledWith(
        { _id: 'notif-id-1' },
        { $set: { 'metadata.emailSent': true, 'metadata.email': 'bob@example.com' } },
      );
      // Successful ack
      expect(channel.ack).toHaveBeenCalledWith(retryMsg);
    });
  });

  describe('2. RSVP Cancellation Notifications (event.cancelled)', () => {
    it('notifies all active RSVP holders (GOING & MAYBE) from enriched event contract', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      (Notification.findOne as jest.Mock).mockResolvedValue(null);
      (Notification.create as jest.Mock).mockResolvedValue({ _id: 'notif-id' });

      const msg = createMockMessage('event.cancelled', {
        eventId: 'event-uuid-999',
        eventType: 'event.cancelled',
        data: {
          eventId: 'event-uuid-999',
          organizerId: 'organizer-uuid',
          reason: 'Severe weather alert',
          attendees: [
            { userId: 'user-going-1', status: 'GOING' },
            { userId: 'user-maybe-2', status: 'MAYBE' },
            { userId: 'user-notgoing-3', status: 'NOT_GOING' }, // Should be excluded
          ],
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      // Attendee 1 (GOING)
      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'user-going-1',
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: "The event you RSVP'd to was marked as cancelled. Reason: Severe weather alert",
        metadata: {
          eventId: 'event-uuid-999',
          reason: 'Severe weather alert',
          rsvpStatus: 'GOING',
          role: 'attendee',
        },
      });

      // Attendee 2 (MAYBE)
      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'user-maybe-2',
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: "The event you RSVP'd to was marked as cancelled. Reason: Severe weather alert",
        metadata: {
          eventId: 'event-uuid-999',
          reason: 'Severe weather alert',
          rsvpStatus: 'MAYBE',
          role: 'attendee',
        },
      });

      // NOT_GOING user must not be notified
      expect(Notification.create).not.toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-notgoing-3' }),
      );

      // Organizer confirmation notification
      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'organizer-uuid',
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: 'Your event was marked as cancelled. Reason: Severe weather alert',
        metadata: {
          eventId: 'event-uuid-999',
          reason: 'Severe weather alert',
        },
      });

      expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it('queries Event Service REST API when contract attendees are absent (never other service DB)', async () => {
      const { channel } = createMockChannel();
      const mockEventApiClient: IEventApiClient = {
        getActiveRsvps: jest.fn().mockResolvedValue([
          { userId: 'user-api-attendee-1', status: 'GOING' },
          { userId: 'user-api-attendee-2', status: 'MAYBE' },
        ]),
      };

      const consumer = new NotificationConsumer({
        logger,
        eventApiClient: mockEventApiClient,
      });
      await consumer.underlyingConsumer.setChannel(channel);

      (Notification.findOne as jest.Mock).mockResolvedValue(null);
      (Notification.create as jest.Mock).mockResolvedValue({ _id: 'notif-id' });

      const msg = createMockMessage('event.cancelled', {
        eventId: 'event-uuid-api',
        eventType: 'event.cancelled',
        data: {
          eventId: 'event-uuid-api',
          organizerId: 'org-id',
          reason: 'Instructor sick',
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(mockEventApiClient.getActiveRsvps).toHaveBeenCalledWith('event-uuid-api');

      // Created notification for both API-provided attendees
      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'user-api-attendee-1',
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: "The event you RSVP'd to was marked as cancelled. Reason: Instructor sick",
        metadata: {
          eventId: 'event-uuid-api',
          reason: 'Instructor sick',
          rsvpStatus: 'GOING',
          role: 'attendee',
        },
      });

      expect(Notification.create).toHaveBeenCalledWith({
        userId: 'user-api-attendee-2',
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: "The event you RSVP'd to was marked as cancelled. Reason: Instructor sick",
        metadata: {
          eventId: 'event-uuid-api',
          reason: 'Instructor sick',
          rsvpStatus: 'MAYBE',
          role: 'attendee',
        },
      });

      expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it('handles Event API failure with bounded retry backoff', async () => {
      const { channel } = createMockChannel();
      const mockEventApiClient: IEventApiClient = {
        getActiveRsvps: jest.fn().mockRejectedValue(new Error('Event Service unavailable (503)')),
      };

      const consumer = new NotificationConsumer({
        logger,
        eventApiClient: mockEventApiClient,
      });
      await consumer.underlyingConsumer.setChannel(channel);

      const msg = createMockMessage(
        'event.cancelled',
        {
          eventId: 'event-uuid-fail',
          eventType: 'event.cancelled',
          data: {
            eventId: 'event-uuid-fail',
            organizerId: 'org-id',
          },
        },
        0,
      );

      await consumer.underlyingConsumer.handleMessage(msg);

      // Failed attempt should hand off to isolated retry queue
      expect(channel.publish).toHaveBeenCalledWith(
        'notification_events_q.retry',
        'notification_events_q',
        expect.any(Buffer),
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-retry-count': 1 }),
        }),
      );
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });

    it('idempotency: redelivered event.cancelled does not duplicate notifications', async () => {
      const { channel } = createMockChannel();
      const consumer = new NotificationConsumer({ logger });
      await consumer.underlyingConsumer.setChannel(channel);

      // Simulate notifications already exist
      (Notification.findOne as jest.Mock).mockResolvedValue({
        _id: 'existing-cancelled-notif',
        userId: 'user-1',
        type: 'EVENT_CANCELLED',
      });

      const msg = createMockMessage('event.cancelled', {
        eventId: 'event-uuid-dup',
        eventType: 'event.cancelled',
        data: {
          eventId: 'event-uuid-dup',
          organizerId: 'org-id',
          attendees: [{ userId: 'user-1', status: 'GOING' }],
        },
      });

      await consumer.underlyingConsumer.handleMessage(msg);

      expect(Notification.create).not.toHaveBeenCalled();
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });

  describe('3. Template Rendering Validation', () => {
    it('renderWelcomeEmailHtml renders complete HTML with greeting and interests', () => {
      const html = renderWelcomeEmailHtml({
        username: 'charlie',
        email: 'charlie@example.com',
        interests: ['hiking', 'rock-climbing'],
      });

      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('charlie');
      expect(html).toContain('#hiking');
      expect(html).toContain('#rock-climbing');
      expect(html).toContain('Welcome to Hoppy! 🐇');
    });

    it('renderWelcomeEmailText renders plain text version', () => {
      const text = renderWelcomeEmailText({
        username: 'charlie',
        email: 'charlie@example.com',
        interests: ['hiking'],
      });

      expect(text).toContain('Hi charlie,');
      expect(text).toContain('Welcome to Hoppy! 🐇');
      expect(text).toContain('hiking');
    });
  });
});
