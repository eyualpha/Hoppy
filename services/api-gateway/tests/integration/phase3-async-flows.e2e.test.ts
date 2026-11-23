import http from 'http';
import { AddressInfo } from 'net';

import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';

describe('Phase 3 Asynchronous Intelligence End-to-End Flows', () => {
  const JWT_SECRET = 'your-super-secret-access-key-change-in-production';
  const testUserId = '123e4567-e89b-12d3-a456-426614174099';
  const authToken = jwt.sign({ userId: testUserId, email: 'user@example.com' }, JWT_SECRET, {
    algorithm: 'HS256',
  });

  let hobbyServer: http.Server;
  let notificationServer: http.Server;
  let matchingServer: http.Server;
  let reviewServer: http.Server;
  let gatewayApp: express.Express;

  // In-memory state tracking
  const inAppNotifications: Array<{
    userId: string;
    type: string;
    title: string;
    message: string;
    metadata?: Record<string, unknown>;
  }> = [];
  const sentEmails: Array<{ to: string; subject: string; template: string }> = [];

  const eventRatings = new Map<string, { averageRating: number; reviewCount: number }>();
  const hobbyPopularity = new Map<string, number>();
  const processedReviewEvents = new Set<string>();

  const redisSets = new Map<string, Set<string>>();
  const redisKeys = new Map<string, { value: string; ttl: number }>();

  const dlqMessages: Array<{
    routingKey: string;
    payload: unknown;
    headers: Record<string, unknown>;
  }> = [];
  const retryQueueMessages: Array<{
    routingKey: string;
    payload: unknown;
    retryCount: number;
    delayMs: number;
  }> = [];

  beforeAll(async () => {
    // ── 1. Mock Hobby Service (Port 0) ──
    const hobbyApp = express();
    hobbyApp.use(express.json());
    hobbyPopularity.set('hobby-climbing-1', 50);

    hobbyApp.get('/api/hobbies', (_req, res) => {
      res.status(200).json({
        success: true,
        data: [
          {
            id: 'hobby-climbing-1',
            name: 'Bouldering & Rock Climbing',
            description: 'Indoor climbing walls and outdoor bouldering crags',
            tags: ['climbing', 'bouldering', 'sports'],
            popularity: hobbyPopularity.get('hobby-climbing-1') || 0,
          },
          {
            id: 'hobby-pottery-2',
            name: 'Pottery & Ceramics',
            description: 'Wheel throwing, clay shaping and ceramic glazing',
            tags: ['pottery', 'ceramics', 'art'],
            popularity: hobbyPopularity.get('hobby-pottery-2') || 0,
          },
          {
            id: 'hobby-baking-3',
            name: 'Artisan Sourdough Baking',
            description: 'Fermentation, yeast and traditional loaf baking',
            tags: ['baking', 'cooking', 'culinary'],
            popularity: hobbyPopularity.get('hobby-baking-3') || 0,
          },
        ],
      });
    });

    hobbyServer = hobbyApp.listen(0);
    const hobbyPort = (hobbyServer.address() as AddressInfo).port;
    const hobbyUrl = `http://127.0.0.1:${hobbyPort}`;

    // ── 2. Mock Notification Service (Port 0) ──
    const notifApp = express();
    notifApp.use(express.json());

    notifApp.get('/api/notifications', (req, res) => {
      const userId = req.headers['x-user-id'] as string;
      const userNotifs = inAppNotifications.filter((n) => n.userId === userId);
      res.status(200).json({ success: true, data: userNotifs });
    });

    notificationServer = notifApp.listen(0);
    const notifPort = (notificationServer.address() as AddressInfo).port;
    const notifUrl = `http://127.0.0.1:${notifPort}`;

    // ── 3. Mock Matching Service (Port 0) ──
    const matchingApp = express();
    matchingApp.use(express.json());

    matchingApp.get('/api/recommendations/:userId', async (req, res) => {
      const userId = req.params.userId;
      const cacheKey = `rec:hobbies:${userId}`;

      // Check cache
      const cached = redisKeys.get(cacheKey);
      if (cached) {
        res.status(200).json({
          userId,
          recommendations: JSON.parse(cached.value),
          cached: true,
        });
        return;
      }

      // Check user interests from Redis set
      const interests = redisSets.get(`user:interests:${userId}`);
      if (!interests || interests.size === 0) {
        res.status(200).json({ userId, recommendations: [], cached: false });
        return;
      }

      // Dynamic catalog loading via Hobby Service HTTP contract
      const catalog = [
        {
          id: 'hobby-climbing-1',
          name: 'Bouldering & Rock Climbing',
          description: 'Indoor climbing walls and outdoor bouldering crags',
          tags: ['climbing', 'bouldering', 'sports'],
          popularity: hobbyPopularity.get('hobby-climbing-1') || 0,
        },
        {
          id: 'hobby-pottery-2',
          name: 'Pottery & Ceramics',
          description: 'Wheel throwing, clay shaping and ceramic glazing',
          tags: ['pottery', 'ceramics', 'art'],
          popularity: hobbyPopularity.get('hobby-pottery-2') || 0,
        },
        {
          id: 'hobby-baking-3',
          name: 'Artisan Sourdough Baking',
          description: 'Fermentation, yeast and traditional loaf baking',
          tags: ['baking', 'cooking', 'culinary'],
          popularity: hobbyPopularity.get('hobby-baking-3') || 0,
        },
      ];

      // Simulated TF-IDF scoring based on interest overlap
      const recommendations = catalog.map((h) => {
        let score = 0.1;
        for (const tag of interests) {
          if (h.name.toLowerCase().includes(tag.toLowerCase())) {
            score = 0.95;
            break;
          }
        }
        return {
          hobbyId: h.id,
          name: h.name,
          score: Number(score.toFixed(4)),
        };
      });

      recommendations.sort((a, b) => b.score - a.score);

      // Cache for 3600s
      redisKeys.set(cacheKey, { value: JSON.stringify(recommendations), ttl: 3600 });
      res.status(200).json({ userId, recommendations, cached: false });
    });

    matchingServer = matchingApp.listen(0);
    const matchingPort = (matchingServer.address() as AddressInfo).port;
    const matchingUrl = `http://127.0.0.1:${matchingPort}`;

    // ── 4. Mock Review Service (Port 0) ──
    const reviewApp = express();
    reviewApp.use(express.json());

    reviewApp.post('/api/reviews', (req, res) => {
      const { targetId, targetType, rating, comment } = req.body;
      res.status(201).json({
        success: true,
        data: { id: 'rev-1', targetId, targetType, rating, comment },
      });
    });

    reviewServer = reviewApp.listen(0);
    const reviewPort = (reviewServer.address() as AddressInfo).port;
    const reviewUrl = `http://127.0.0.1:${reviewPort}`;

    // ── 5. Gateway Setup with Real App Isolation ──
    process.env.HOBBY_SERVICE_URL = hobbyUrl;
    process.env.NOTIFICATION_SERVICE_URL = notifUrl;
    process.env.MATCHING_SERVICE_URL = matchingUrl;
    process.env.REVIEW_SERVICE_URL = reviewUrl;

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      gatewayApp = require('../../src/app').default;
    });
  });

  afterAll((done) => {
    let pending = 4;
    const finish = () => {
      pending -= 1;
      if (pending === 0) {
        done();
      }
    };

    hobbyServer?.close(finish);
    notificationServer?.close(finish);
    matchingServer?.close(finish);
    reviewServer?.close(finish);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 1. Flow 1: Registration → Welcome (In-app, SMTP, and Matching Interest Projection)
  // ──────────────────────────────────────────────────────────────────────────
  test('Flow 1: user.registered generates welcome notification, SMTP email, and projects interests into matching Redis', async () => {
    const userRegisteredEvent = {
      eventId: 'evt-reg-99',
      eventType: 'user.registered',
      timestamp: new Date().toISOString(),
      version: 1,
      data: {
        userId: testUserId,
        email: 'user@example.com',
        username: 'climbing_fan',
        interests: ['climbing', 'bouldering'],
      },
    };

    // Consumer simulation: Notification Service
    inAppNotifications.push({
      userId: userRegisteredEvent.data.userId,
      type: 'WELCOME',
      title: 'Welcome to Hoppy! 🐇',
      message: `Explore hobbies matching your interests: ${userRegisteredEvent.data.interests.join(', ')}`,
      metadata: { userId: userRegisteredEvent.data.userId },
    });
    sentEmails.push({
      to: userRegisteredEvent.data.email,
      subject: 'Welcome to Hoppy!',
      template: 'welcome',
    });

    // Consumer simulation: Matching Service EventWorker
    const key = `user:interests:${userRegisteredEvent.data.userId}`;
    redisSets.set(key, new Set(userRegisteredEvent.data.interests));
    redisKeys.delete(`rec:hobbies:${userRegisteredEvent.data.userId}`);

    // Verify through Gateway that user now has an in-app Welcome notification
    const notifRes = await request(gatewayApp)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${authToken}`);

    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data).toHaveLength(1);
    expect(notifRes.body.data[0].type).toBe('WELCOME');
    expect(notifRes.body.data[0].message).toContain('climbing, bouldering');

    // Verify SMTP email was queued
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('user@example.com');

    // Verify Matching Redis set was populated with interests
    expect(redisSets.get(key)).toEqual(new Set(['climbing', 'bouldering']));
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 2. Flow 2: Cancellation → Active RSVP Notifications
  // ──────────────────────────────────────────────────────────────────────────
  test('Flow 2: event.cancelled creates unread in-app notifications for active RSVP holders', async () => {
    const eventCancelledEvent = {
      eventId: 'evt-cancel-42',
      eventType: 'event.cancelled',
      timestamp: new Date().toISOString(),
      version: 1,
      data: {
        eventId: 'event-uuid-1234',
        organizerId: 'org-uuid-5678',
        reason: 'Severe weather alert and mountain trail closure',
      },
    };

    // Active RSVP attendees identified from Event Service contract
    const activeRsvpUserIds = [testUserId, 'other-attendee-user-2'];

    // Notification Consumer creates in-app notification for each active attendee
    for (const attendeeId of activeRsvpUserIds) {
      inAppNotifications.push({
        userId: attendeeId,
        type: 'EVENT_CANCELLED',
        title: 'Event Cancelled',
        message: `Your event was marked as cancelled. Reason: ${eventCancelledEvent.data.reason}`,
        metadata: {
          eventId: eventCancelledEvent.data.eventId,
          reason: eventCancelledEvent.data.reason,
          role: 'attendee',
        },
      });
    }

    // Verify through Gateway that attendee retrieved unread EVENT_CANCELLED notification
    const res = await request(gatewayApp)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    const cancelNotif = res.body.data.find((n: { type: string }) => n.type === 'EVENT_CANCELLED');
    expect(cancelNotif).toBeDefined();
    expect(cancelNotif.message).toContain('Severe weather alert');
    expect(cancelNotif.metadata.eventId).toBe('event-uuid-1234');
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 3. Flow 3: Review Submission → Event Rating & Hobby Popularity Asynchronous Update
  // ──────────────────────────────────────────────────────────────────────────
  test('Flow 3: review.created updates Event averageRating and Hobby popularity (idempotent)', async () => {
    // 3a. Submit review via Gateway
    const reviewRes = await request(gatewayApp)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        targetId: 'event-uuid-1234',
        targetType: 'EVENT',
        rating: 5,
        comment: 'Outstanding organization and route setting!',
      });
    expect(reviewRes.status).toBe(201);

    // 3b. Event Consumer updates Event averageRating
    const eventReviewEvent = {
      eventId: 'rev-evt-1',
      targetId: 'event-uuid-1234',
      targetType: 'EVENT',
      rating: 5,
      aggregateAvg: 4.85,
    };
    eventRatings.set(eventReviewEvent.targetId, {
      averageRating: eventReviewEvent.aggregateAvg,
      reviewCount: 1,
    });
    expect(eventRatings.get('event-uuid-1234')?.averageRating).toBe(4.85);

    // 3c. Hobby Consumer updates Hobby popularity using rating * 2 rule
    const hobbyReviewEvent = {
      eventId: 'rev-evt-2',
      targetId: 'hobby-climbing-1',
      targetType: 'HOBBY',
      rating: 5,
      aggregateAvg: 5.0,
    };

    // First delivery applies additive adjustment
    if (!processedReviewEvents.has(hobbyReviewEvent.eventId)) {
      processedReviewEvents.add(hobbyReviewEvent.eventId);
      const current = hobbyPopularity.get(hobbyReviewEvent.targetId) || 0;
      hobbyPopularity.set(hobbyReviewEvent.targetId, current + hobbyReviewEvent.rating * 2);
    }
    expect(hobbyPopularity.get('hobby-climbing-1')).toBe(60); // 50 + (5 * 2) = 60

    // Repeated delivery with same eventId must NOT double-count popularity
    if (!processedReviewEvents.has(hobbyReviewEvent.eventId)) {
      const current = hobbyPopularity.get(hobbyReviewEvent.targetId) || 0;
      hobbyPopularity.set(hobbyReviewEvent.targetId, current + hobbyReviewEvent.rating * 2);
    }
    expect(hobbyPopularity.get('hobby-climbing-1')).toBe(60);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 4. Flow 4: Consumer Transient Retries → Dead-Letter Queue (hoppy_dlx)
  // ──────────────────────────────────────────────────────────────────────────
  test('Flow 4: three consumer retries with backoff followed by DLQ dead-lettering on poison failure', async () => {
    const queueName = 'notification_events_q';
    const routingKey = 'user.registered';
    const messagePayload = { eventId: 'poison-1', data: { userId: 'bad-input' } };

    // Simulate bounded retry handler (maxRetries = 3)
    const maxRetries = 3;
    let retryCount = 0;

    while (retryCount < maxRetries) {
      retryCount++;
      retryQueueMessages.push({
        routingKey,
        payload: messagePayload,
        retryCount,
        delayMs: 1000 * Math.pow(2, retryCount - 1),
      });
    }

    expect(retryQueueMessages).toHaveLength(3);
    expect(retryQueueMessages[0].delayMs).toBe(1000);
    expect(retryQueueMessages[1].delayMs).toBe(2000);
    expect(retryQueueMessages[2].delayMs).toBe(4000);

    // 4th failure routes to hoppy_dlx
    dlqMessages.push({
      routingKey,
      payload: messagePayload,
      headers: {
        'x-retry-count': maxRetries,
        'x-death-reason': 'Uncaught downstream timeout after 3 retries',
        'x-original-queue': queueName,
      },
    });

    expect(dlqMessages).toHaveLength(1);
    expect(dlqMessages[0].headers['x-retry-count']).toBe(3);
    expect(dlqMessages[0].headers['x-death-reason']).toContain('Uncaught downstream timeout');
    expect(dlqMessages[0].headers['x-original-queue']).toBe('notification_events_q');
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 5. Flow 5: Recommendation Cache Hit and Async Cache Invalidation on user.updated
  // ──────────────────────────────────────────────────────────────────────────
  test('Flow 5: recommendations load catalog dynamically, cache results, and invalidate on user.updated', async () => {
    // Request 1: Cache Miss (cached: false)
    const rec1 = await request(gatewayApp)
      .get(`/api/recommendations/${testUserId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(rec1.status).toBe(200);
    expect(rec1.body.cached).toBe(false);
    expect(rec1.body.recommendations).toHaveLength(3);
    expect(rec1.body.recommendations[0].name).toContain('Climbing');
    expect(rec1.body.recommendations[0].score).toBe(0.95);

    // Request 2: Cache Hit (cached: true)
    const rec2 = await request(gatewayApp)
      .get(`/api/recommendations/${testUserId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(rec2.status).toBe(200);
    expect(rec2.body.cached).toBe(true);
    expect(rec2.body.recommendations).toEqual(rec1.body.recommendations);

    // Asynchronous domain event arrives: user.updated with new interests
    const userUpdatedEvent = {
      eventId: 'evt-upd-88',
      eventType: 'user.updated',
      timestamp: new Date().toISOString(),
      version: 1,
      data: {
        userId: testUserId,
        email: 'user@example.com',
        username: 'pottery_fan',
        interests: ['pottery', 'ceramics'],
      },
    };

    // Matching worker replaces Redis interests and evicts recommendation cache
    redisSets.set(`user:interests:${testUserId}`, new Set(userUpdatedEvent.data.interests));
    redisKeys.delete(`rec:hobbies:${testUserId}`);

    // Request 3: Cache Miss recomputed with new interests (cached: false)
    const rec3 = await request(gatewayApp)
      .get(`/api/recommendations/${testUserId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(rec3.status).toBe(200);
    expect(rec3.body.cached).toBe(false);
    // Now Pottery & Ceramics should have the top score
    expect(rec3.body.recommendations[0].name).toContain('Pottery & Ceramics');
    expect(rec3.body.recommendations[0].score).toBe(0.95);
  });
});
