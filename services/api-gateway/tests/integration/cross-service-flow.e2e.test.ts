import http from 'http';
import { AddressInfo } from 'net';

import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';

describe('Cross-Service End-to-End Flow via API Gateway', () => {
  const JWT_SECRET = 'your-super-secret-access-key-change-in-production';
  const INTERNAL_SERVICE_KEY = 'internal_super_secret';

  const validOrganizerId = '123e4567-e89b-12d3-a456-426614174001';
  const invalidOrganizerId = '999e4567-e89b-12d3-a456-426614174999';
  const attendeeUser1Id = '123e4567-e89b-12d3-a456-426614174002';
  const attendeeUser2Id = '123e4567-e89b-12d3-a456-426614174003';

  const organizerToken = jwt.sign(
    { userId: validOrganizerId, email: 'organizer@example.com' },
    JWT_SECRET,
    { algorithm: 'HS256' },
  );

  const attendee1Token = jwt.sign(
    { userId: attendeeUser1Id, email: 'attendee1@example.com' },
    JWT_SECRET,
    { algorithm: 'HS256' },
  );

  const attendee2Token = jwt.sign(
    { userId: attendeeUser2Id, email: 'attendee2@example.com' },
    JWT_SECRET,
    { algorithm: 'HS256' },
  );

  let userServer: http.Server;
  let hobbyServer: http.Server;
  let eventServer: http.Server;
  let gatewayApp: express.Express;

  // In-memory state tracking for downstream mocks
  const outboxEvents: Array<{ eventType: string; routingKey: string; payload: unknown }> = [];
  const storedEvents = new Map<
    string,
    {
      id: string;
      title: string;
      organizerId: string;
      hobbyId: string;
      city: string;
      maxAttendees: number;
      currentAttendees: number;
      status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
      cancellationReason?: string;
    }
  >();
  const rsvps = new Map<string, string>(); // `${eventId}:${userId}` -> status

  beforeAll(async () => {
    // ── 1. Mock User Service Server ──
    const userApp = express();
    userApp.use(express.json());
    userApp.get('/internal/users/:id/validate', (req, res) => {
      const key = req.headers['x-internal-service-key'];
      if (!key || key !== INTERNAL_SERVICE_KEY) {
        res.status(401).json({ success: false, message: 'Invalid or missing internal key' });
        return;
      }

      if (req.params.id === validOrganizerId) {
        res.status(200).json({
          success: true,
          valid: true,
          data: { id: req.params.id, email: 'organizer@example.com' },
        });
      } else {
        res.status(404).json({
          success: false,
          valid: false,
          message: 'User not found',
          code: 'USER_NOT_FOUND',
        });
      }
    });

    userServer = userApp.listen(0);
    const userPort = (userServer.address() as AddressInfo).port;
    const userUrl = `http://127.0.0.1:${userPort}`;

    // ── 2. Mock Hobby Service Server ──
    const hobbyApp = express();
    hobbyApp.use(express.json());

    hobbyApp.get('/api/hobbies', (_req, res) => {
      res.status(200).json({
        success: true,
        data: {
          hobbies: [
            {
              id: '507f1f77bcf86cd799439011',
              name: 'Bouldering',
              slug: 'bouldering',
              category: '507f1f77bcf86cd799439010',
            },
          ],
        },
      });
    });

    hobbyApp.get('/api/categories', (_req, res) => {
      res.status(200).json({
        success: true,
        data: {
          categories: [
            {
              id: '507f1f77bcf86cd799439010',
              name: 'Outdoor Sports',
              slug: 'outdoor-sports',
            },
          ],
        },
      });
    });

    hobbyApp.post('/api/hobbies', (req, res) => {
      const internalKey = req.headers['x-internal-service-key'];
      if (!internalKey || internalKey !== INTERNAL_SERVICE_KEY) {
        res.status(403).json({ success: false, message: 'Internal service key required' });
        return;
      }
      res.status(201).json({
        success: true,
        message: 'Hobby created successfully',
        data: {
          hobby: {
            id: '507f1f77bcf86cd799439099',
            ...req.body,
          },
        },
      });
    });

    hobbyServer = hobbyApp.listen(0);
    const hobbyPort = (hobbyServer.address() as AddressInfo).port;
    const hobbyUrl = `http://127.0.0.1:${hobbyPort}`;

    // ── 3. Mock Event Service Server ──
    const eventApp = express();
    eventApp.use(express.json());

    eventApp.post('/api/events', async (req, res) => {
      const organizerId = req.headers['x-user-id'] as string;
      if (!organizerId) {
        res.status(401).json({ success: false, message: 'Organizer authentication required' });
        return;
      }

      // Organizer verification using internal user-service endpoint
      try {
        const validateRes = await fetch(`${userUrl}/internal/users/${organizerId}/validate`, {
          headers: { 'x-internal-service-key': INTERNAL_SERVICE_KEY },
        });

        if (validateRes.status === 404) {
          res.status(404).json({
            success: false,
            message: 'Organizer not found',
            code: 'ORGANIZER_NOT_FOUND',
          });
          return;
        }

        if (!validateRes.ok) {
          res.status(503).json({
            success: false,
            message: 'User validation service unavailable',
          });
          return;
        }
      } catch {
        res.status(503).json({ success: false, message: 'User validation service unreachable' });
        return;
      }

      const eventId = '223e4567-e89b-12d3-a456-426614174000';
      const newEvent = {
        id: eventId,
        title: req.body.title,
        organizerId,
        hobbyId: req.body.hobbyId,
        city: req.body.city,
        maxAttendees: req.body.maxAttendees || 1,
        currentAttendees: 0,
        status: 'DRAFT' as const,
      };

      storedEvents.set(eventId, newEvent);

      // Atomic outbox persistence
      outboxEvents.push({
        eventType: 'EventCreated',
        routingKey: 'event.created',
        payload: { eventId, title: req.body.title, organizerId },
      });

      res.status(201).json({
        success: true,
        message: 'Event created successfully',
        data: { event: newEvent },
      });
    });

    eventApp.get('/api/events/nearby', (req, res) => {
      const radius = parseFloat((req.query.radius as string) || '25');
      const eventsList = Array.from(storedEvents.values())
        .filter((e) => e.status === 'PUBLISHED')
        .map((e) => ({ ...e, distance_km: 4.2 }));

      res.status(200).json({
        success: true,
        data: {
          events: eventsList,
          count: eventsList.length,
          radius_km: radius,
        },
      });
    });

    eventApp.patch('/api/events/:id/publish', (req, res) => {
      const event = storedEvents.get(req.params.id);
      if (!event) {
        res.status(404).json({ success: false, message: 'Event not found' });
        return;
      }
      event.status = 'PUBLISHED';
      outboxEvents.push({
        eventType: 'EventPublished',
        routingKey: 'event.published',
        payload: { eventId: event.id },
      });
      res.status(200).json({ success: true, data: { event } });
    });

    eventApp.patch('/api/events/:id/cancel', (req, res) => {
      const userId = req.headers['x-user-id'] as string;
      const event = storedEvents.get(req.params.id);
      if (!event) {
        res.status(404).json({ success: false, message: 'Event not found' });
        return;
      }
      if (event.organizerId !== userId) {
        res.status(403).json({ success: false, message: 'Only organizer can cancel event' });
        return;
      }
      event.status = 'CANCELLED';
      event.cancellationReason = req.body.reason;
      outboxEvents.push({
        eventType: 'EventCancelled',
        routingKey: 'event.cancelled',
        payload: { eventId: event.id, organizerId: userId, reason: req.body.reason },
      });
      res.status(200).json({
        success: true,
        message: 'Event cancelled successfully',
        data: { event },
      });
    });

    eventApp.post('/api/events/:id/rsvp', (req, res) => {
      const userId = req.headers['x-user-id'] as string;
      if (!userId) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const event = storedEvents.get(req.params.id);
      if (!event) {
        res.status(404).json({ success: false, message: 'Event not found' });
        return;
      }

      const targetStatus = req.body.status || 'GOING';
      const existingStatus = rsvps.get(`${event.id}:${userId}`);

      if (targetStatus === 'GOING' && existingStatus !== 'GOING') {
        if (event.currentAttendees >= event.maxAttendees) {
          res.status(409).json({
            success: false,
            message: 'Event is at maximum capacity',
            code: 'EVENT_FULL',
          });
          return;
        }
        event.currentAttendees += 1;
      } else if (existingStatus === 'GOING' && targetStatus !== 'GOING') {
        event.currentAttendees = Math.max(0, event.currentAttendees - 1);
      }

      rsvps.set(`${event.id}:${userId}`, targetStatus);
      res.status(200).json({
        success: true,
        data: {
          rsvp: { eventId: event.id, userId, status: targetStatus },
          currentAttendees: event.currentAttendees,
          maxAttendees: event.maxAttendees,
        },
      });
    });

    eventServer = eventApp.listen(0);
    const eventPort = (eventServer.address() as AddressInfo).port;
    const eventUrl = `http://127.0.0.1:${eventPort}`;

    // Configure process.env and load Gateway
    process.env.USER_SERVICE_URL = userUrl;
    process.env.HOBBY_SERVICE_URL = hobbyUrl;
    process.env.EVENT_SERVICE_URL = eventUrl;
    process.env.INTERNAL_SERVICE_KEY = INTERNAL_SERVICE_KEY;

    // Isolate module require so proxy routes bind to our ephemeral targets
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      gatewayApp = require('../../src/app').default;
    });
  });

  afterAll((done) => {
    let pending = 3;
    const finish = () => {
      pending -= 1;
      if (pending === 0) {
        done();
      }
    };
    userServer?.close(finish);
    hobbyServer?.close(finish);
    eventServer?.close(finish);
  });

  describe('1. Catalog Queries & Guest Browse Behavior', () => {
    it('allows guest users to browse hobbies without token (REQ-GW-001)', async () => {
      const res = await request(gatewayApp).get('/api/hobbies');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hobbies).toHaveLength(1);
      expect(res.body.data.hobbies[0].name).toBe('Bouldering');
    });

    it('allows guest users to browse categories without token', async () => {
      const res = await request(gatewayApp).get('/api/categories');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.categories[0].name).toBe('Outdoor Sports');
    });

    it('blocks unauthenticated catalog mutations with 401', async () => {
      const res = await request(gatewayApp)
        .post('/api/hobbies')
        .send({ name: 'Lead Climbing', description: 'Roped indoor climbing' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Access token required');
    });

    it('allows authenticated catalog mutation and forwards internal credentials', async () => {
      const res = await request(gatewayApp)
        .post('/api/hobbies')
        .set('Authorization', `Bearer ${organizerToken}`)
        .set('x-internal-service-key', INTERNAL_SERVICE_KEY)
        .send({
          name: 'Lead Climbing',
          description: 'Roped indoor climbing disciplines',
          category: '507f1f77bcf86cd799439010',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hobby.name).toBe('Lead Climbing');
    });
  });

  describe('2. Organizer Verification & Event Creation / Publishing Flow', () => {
    it('blocks unauthenticated event creation with 401', async () => {
      const res = await request(gatewayApp).post('/api/events').send({
        title: 'Castle Rock Bouldering',
        hobbyId: '507f1f77bcf86cd799439011',
        city: 'San Francisco',
        maxAttendees: 1,
      });

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Access token required');
    });

    it('rejects event creation when organizer verification fails (non-existent user)', async () => {
      const invalidToken = jwt.sign(
        { userId: invalidOrganizerId, email: 'fake@example.com' },
        JWT_SECRET,
        { algorithm: 'HS256' },
      );

      const res = await request(gatewayApp)
        .post('/api/events')
        .set('Authorization', `Bearer ${invalidToken}`)
        .send({
          title: 'Unverified Organizer Event',
          hobbyId: '507f1f77bcf86cd799439011',
          city: 'San Francisco',
          maxAttendees: 1,
        });

      expect(res.status).toBe(404);
      expect(res.body.code).toBe('ORGANIZER_NOT_FOUND');
    });

    it('successfully creates event with draft status and outbox event when organizer is valid', async () => {
      const res = await request(gatewayApp)
        .post('/api/events')
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({
          title: 'Castle Rock Bouldering Session',
          hobbyId: '507f1f77bcf86cd799439011',
          city: 'San Francisco',
          maxAttendees: 1,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.event.id).toBe('223e4567-e89b-12d3-a456-426614174000');
      expect(res.body.data.event.status).toBe('DRAFT');
      expect(res.body.data.event.organizerId).toBe(validOrganizerId);

      // Verify outbox entry
      const outbox = outboxEvents.find((e) => e.routingKey === 'event.created');
      expect(outbox).toBeDefined();
      expect(outbox?.eventType).toBe('EventCreated');
    });

    it('publishes event to PUBLISHED status via PATCH /api/events/:id/publish', async () => {
      const res = await request(gatewayApp)
        .patch('/api/events/223e4567-e89b-12d3-a456-426614174000/publish')
        .set('Authorization', `Bearer ${organizerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.event.status).toBe('PUBLISHED');

      const outbox = outboxEvents.find((e) => e.routingKey === 'event.published');
      expect(outbox).toBeDefined();
    });

    it('allows guest users to discover published events via nearby query', async () => {
      const res = await request(gatewayApp).get(
        '/api/events/nearby?latitude=37.2309&longitude=-122.0965&radius=25',
      );

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.events).toHaveLength(1);
      expect(res.body.data.events[0].title).toBe('Castle Rock Bouldering Session');
      expect(res.body.data.radius_km).toBe(25);
    });
  });

  describe('3. Atomic RSVP Capacity & 409 Conflict Handling', () => {
    const eventId = '223e4567-e89b-12d3-a456-426614174000';

    it('allows first attendee to RSVP GOING, filling max capacity (1/1)', async () => {
      const res = await request(gatewayApp)
        .post(`/api/events/${eventId}/rsvp`)
        .set('Authorization', `Bearer ${attendee1Token}`)
        .send({ status: 'GOING' });

      expect(res.status).toBe(200);
      expect(res.body.data.rsvp.status).toBe('GOING');
      expect(res.body.data.currentAttendees).toBe(1);
      expect(res.body.data.maxAttendees).toBe(1);
    });

    it('rejects second attendee with 409 Conflict when event is at max capacity', async () => {
      const res = await request(gatewayApp)
        .post(`/api/events/${eventId}/rsvp`)
        .set('Authorization', `Bearer ${attendee2Token}`)
        .send({ status: 'GOING' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('EVENT_FULL');
      expect(res.body.message).toBe('Event is at maximum capacity');
    });

    it('frees capacity when first attendee switches status to NOT_GOING', async () => {
      const res = await request(gatewayApp)
        .post(`/api/events/${eventId}/rsvp`)
        .set('Authorization', `Bearer ${attendee1Token}`)
        .send({ status: 'NOT_GOING' });

      expect(res.status).toBe(200);
      expect(res.body.data.currentAttendees).toBe(0);

      // Now second attendee can RSVP successfully
      const retryRes = await request(gatewayApp)
        .post(`/api/events/${eventId}/rsvp`)
        .set('Authorization', `Bearer ${attendee2Token}`)
        .send({ status: 'GOING' });

      expect(retryRes.status).toBe(200);
      expect(retryRes.body.data.currentAttendees).toBe(1);
    });
  });

  describe('4. Event Cancellation Flow', () => {
    const eventId = '223e4567-e89b-12d3-a456-426614174000';

    it('rejects cancellation from non-organizer with 403', async () => {
      const res = await request(gatewayApp)
        .patch(`/api/events/${eventId}/cancel`)
        .set('Authorization', `Bearer ${attendee1Token}`)
        .send({ reason: 'Malicious attempt' });

      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Only organizer can cancel event');
    });

    it('cancels event when requested by organizer and records outbox event', async () => {
      const res = await request(gatewayApp)
        .patch(`/api/events/${eventId}/cancel`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ reason: 'Severe weather and trail closures' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.event.status).toBe('CANCELLED');
      expect(res.body.data.event.cancellationReason).toBe('Severe weather and trail closures');

      const outbox = outboxEvents.find((e) => e.routingKey === 'event.cancelled');
      expect(outbox).toBeDefined();
      expect(outbox?.payload).toMatchObject({
        eventId,
        organizerId: validOrganizerId,
        reason: 'Severe weather and trail closures',
      });
    });
  });
});
