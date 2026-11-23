import request from 'supertest';

import app from '../../src/app';
import { prisma } from '../../src/config/database';
import { EventStatus, RsvpStatus } from '../../src/generated/prisma';

jest.mock('../../src/config/database', () => {
  const event = {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };
  const rsvp = {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const outboxEvent = {
    create: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
  };

  return {
    prisma: {
      event,
      rsvp,
      outboxEvent,
      $transaction: jest.fn((callback) =>
        callback({
          event,
          rsvp,
          outboxEvent,
          $queryRaw: jest.fn(),
        }),
      ),
      $queryRaw: jest.fn(),
      $connect: jest.fn().mockResolvedValue(undefined),
      $disconnect: jest.fn().mockResolvedValue(undefined),
    },
    connectDatabase: jest.fn().mockResolvedValue(undefined),
    disconnectDatabase: jest.fn().mockResolvedValue(undefined),
  };
});

describe('Event Service Integration — Nearby Discovery and RSVP API', () => {
  const eventId = '123e4567-e89b-12d3-a456-426614174000';
  const organizerId = '123e4567-e89b-12d3-a456-426614174001';
  const userId = '123e4567-e89b-12d3-a456-426614174002';

  const mockPublishedEvent = {
    id: eventId,
    title: 'Central Park Frisbee',
    description: 'Casual ultimate frisbee match',
    hobbyId: 'frisbee',
    organizerId,
    city: 'New York',
    address: 'Central Park Great Lawn',
    latitude: 40.7812,
    longitude: -73.9665,
    startDate: new Date('2026-12-05T14:00:00Z'),
    endDate: new Date('2026-12-05T16:00:00Z'),
    maxAttendees: 10,
    currentAttendees: 3,
    status: EventStatus.PUBLISHED,
    averageRating: 4.8,
    imageUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/events/nearby', () => {
    it('returns published nearby events ordered nearest first with distance_km', async () => {
      const mockNearbyResults = [
        {
          id: eventId,
          title: 'Central Park Frisbee',
          description: 'Casual ultimate frisbee match',
          hobbyId: 'frisbee',
          organizerId,
          city: 'New York',
          address: 'Central Park Great Lawn',
          latitude: 40.7812,
          longitude: -73.9665,
          startDate: mockPublishedEvent.startDate.toISOString(),
          endDate: mockPublishedEvent.endDate.toISOString(),
          maxAttendees: 10,
          currentAttendees: 3,
          status: EventStatus.PUBLISHED,
          averageRating: 4.8,
          imageUrl: null,
          createdAt: mockPublishedEvent.createdAt.toISOString(),
          updatedAt: mockPublishedEvent.updatedAt.toISOString(),
          distance_km: 1.25,
        },
      ];

      (prisma.$queryRaw as jest.Mock).mockResolvedValue(mockNearbyResults);

      const res = await request(app)
        .get('/api/events/nearby')
        .query({ latitude: 40.785, longitude: -73.968, radius: 25 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.events).toHaveLength(1);
      expect(res.body.data.events[0].id).toBe(eventId);
      expect(res.body.data.events[0].distance_km).toBe(1.25);
    });

    it('rejects nearby requests when latitude or longitude is missing', async () => {
      const res = await request(app).get('/api/events/nearby').query({ radius: 25 });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
    });
  });

  describe('POST /api/events/:id/rsvps', () => {
    it('requires authentication (rejects with 401 when no token or x-user-id)', async () => {
      const res = await request(app).post(`/api/events/${eventId}/rsvps`).send({ status: 'GOING' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('records a new GOING RSVP when space is available', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (callback) => {
        const tx = {
          $queryRaw: jest.fn().mockResolvedValue([
            {
              id: eventId,
              maxAttendees: 10,
              currentAttendees: 3,
              status: EventStatus.PUBLISHED,
            },
          ]),
          event: {
            findUnique: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              currentAttendees: 4,
            }),
            update: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              currentAttendees: 4,
            }),
          },
          rsvp: {
            findUnique: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockResolvedValue({
              id: 'rsvp-100',
              eventId,
              userId,
              status: RsvpStatus.GOING,
              createdAt: new Date(),
            }),
            update: jest.fn(),
          },
          outboxEvent: {
            create: jest.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      });

      const res = await request(app)
        .post(`/api/events/${eventId}/rsvps`)
        .set('x-user-id', userId)
        .send({ status: 'GOING' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.rsvp.status).toBe('GOING');
      expect(res.body.data.event.currentAttendees).toBe(4);
    });

    it('returns 409 Conflict when event is at full capacity and status is GOING', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (callback) => {
        const tx = {
          $queryRaw: jest.fn().mockResolvedValue([
            {
              id: eventId,
              maxAttendees: 5,
              currentAttendees: 5,
              status: EventStatus.PUBLISHED,
            },
          ]),
          event: {
            findUnique: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              maxAttendees: 5,
              currentAttendees: 5,
            }),
          },
          rsvp: {
            findUnique: jest.fn().mockResolvedValue(null),
          },
        };
        return callback(tx);
      });

      const res = await request(app)
        .post(`/api/events/${eventId}/rsvps`)
        .set('x-user-id', userId)
        .send({ status: 'GOING' });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('full capacity');
    });

    it('returns 409 Conflict when attempting to RSVP to a cancelled event', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (callback) => {
        const tx = {
          $queryRaw: jest.fn().mockResolvedValue([
            {
              id: eventId,
              maxAttendees: 10,
              currentAttendees: 2,
              status: EventStatus.CANCELLED,
            },
          ]),
          event: {
            findUnique: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              status: EventStatus.CANCELLED,
            }),
          },
          rsvp: {
            findUnique: jest.fn().mockResolvedValue(null),
          },
        };
        return callback(tx);
      });

      const res = await request(app)
        .post(`/api/events/${eventId}/rsvps`)
        .set('x-user-id', userId)
        .send({ status: 'GOING' });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('cancelled event');
    });

    it('also responds at singular /api/events/:id/rsvp route', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (callback) => {
        const tx = {
          $queryRaw: jest.fn().mockResolvedValue([
            {
              id: eventId,
              maxAttendees: 10,
              currentAttendees: 3,
              status: EventStatus.PUBLISHED,
            },
          ]),
          event: {
            findUnique: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              currentAttendees: 4,
            }),
            update: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              currentAttendees: 4,
            }),
          },
          rsvp: {
            findUnique: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockResolvedValue({
              id: 'rsvp-101',
              eventId,
              userId,
              status: RsvpStatus.GOING,
              createdAt: new Date(),
            }),
          },
          outboxEvent: {
            create: jest.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      });

      const res = await request(app)
        .post(`/api/events/${eventId}/rsvp`)
        .set('x-user-id', userId)
        .send({ status: 'going' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('GET and DELETE /api/events/:id/rsvps', () => {
    it('fetches RSVPs list for event', async () => {
      (prisma.event.findUnique as jest.Mock).mockResolvedValue(mockPublishedEvent);
      (prisma.rsvp.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'rsvp-1',
          eventId,
          userId,
          status: RsvpStatus.GOING,
          createdAt: new Date(),
        },
      ]);

      const res = await request(app).get(`/api/events/${eventId}/rsvps`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.rsvps).toHaveLength(1);
    });

    it('fetches authenticated user RSVP status at /rsvps/me', async () => {
      (prisma.rsvp.findUnique as jest.Mock).mockResolvedValue({
        id: 'rsvp-1',
        eventId,
        userId,
        status: RsvpStatus.GOING,
        createdAt: new Date(),
      });

      const res = await request(app)
        .get(`/api/events/${eventId}/rsvps/me`)
        .set('x-user-id', userId);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.hasRsvp).toBe(true);
      expect(res.body.data.rsvp.status).toBe('GOING');
    });

    it('deletes an RSVP and decrements attendees count', async () => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (callback) => {
        const tx = {
          $queryRaw: jest.fn().mockResolvedValue([
            {
              id: eventId,
              maxAttendees: 10,
              currentAttendees: 4,
              status: EventStatus.PUBLISHED,
            },
          ]),
          event: {
            findUnique: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              currentAttendees: 3,
            }),
            update: jest.fn().mockResolvedValue({
              ...mockPublishedEvent,
              currentAttendees: 3,
            }),
          },
          rsvp: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'rsvp-1',
              eventId,
              userId,
              status: RsvpStatus.GOING,
            }),
            delete: jest.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      });

      const res = await request(app)
        .delete(`/api/events/${eventId}/rsvps`)
        .set('x-user-id', userId);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.event.currentAttendees).toBe(3);
    });
  });

  describe('Health Probes (SRS NFR-OBS-002)', () => {
    it('GET /health returns 200 with service health payload', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('event-service');
      expect(res.body.timestamp).toBeDefined();
    });

    it('GET /health/ready returns readiness response bounded under 200ms', async () => {
      const start = Date.now();
      const res = await request(app).get('/health/ready');
      const duration = Date.now() - start;

      expect(duration).toBeLessThanOrEqual(200);
      expect([200, 503]).toContain(res.status);
      expect(res.body.service).toBe('event-service');
      expect(res.body.checks).toBeDefined();
    });

    it('GET /ready aliases /health/ready per PROJECT.md reconciliation', async () => {
      const res = await request(app).get('/ready');

      expect([200, 503]).toContain(res.status);
      expect(res.body.service).toBe('event-service');
      expect(res.body.checks).toBeDefined();
    });
  });
});
