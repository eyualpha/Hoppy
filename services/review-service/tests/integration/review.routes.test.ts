import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../src/app';
import { config } from '../../src/config';
import { reviewEventPublisher } from '../../src/events/review-publisher';
import { Review } from '../../src/models/Review';

jest.mock('../../src/models/Review', () => ({
  Review: {
    find: jest.fn(),
    findById: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    aggregate: jest.fn(),
    countDocuments: jest.fn(),
  },
}));

jest.mock('../../src/events/review-publisher', () => ({
  reviewEventPublisher: {
    publishReviewCreated: jest.fn().mockResolvedValue({ eventId: 'mock-event-id' }),
  },
}));

describe('Review Service HTTP Routes Integration (HOPPY-21)', () => {
  const secret = config.jwtAccessSecret;
  const userA = 'user-uuid-1111';
  const targetEventId = '123e4567-e89b-12d3-a456-426614174000';
  const targetHobbyId = '507f1f77bcf86cd799439011';

  const validTokenUserA = jwt.sign({ userId: userA, email: 'usera@example.com' }, secret, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/reviews (Authenticated Submission)', () => {
    const validPayload = {
      targetId: targetEventId,
      targetType: 'EVENT',
      rating: 5,
      title: 'Remarkable workshop!',
      comment: 'Top tier equipment and super clear instruction.',
    };

    it('rejects unauthenticated requests with 401 Unauthorized', async () => {
      const res = await request(app).post('/api/reviews').send(validPayload);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Authentication required');
    });

    it('rejects invalid Bearer token with 401', async () => {
      const res = await request(app)
        .post('/api/reviews')
        .set('Authorization', 'Bearer invalid.jwt.token')
        .send(validPayload);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Invalid or expired access token');
    });

    it('successfully creates review and publishes event when authenticated via Bearer JWT', async () => {
      (Review.findOne as jest.Mock).mockResolvedValue(null);
      (Review.create as jest.Mock).mockResolvedValue({
        _id: 'rev-001',
        userId: userA,
        ...validPayload,
        createdAt: new Date().toISOString(),
      });
      (Review.aggregate as jest.Mock).mockResolvedValue([
        {
          _id: null,
          avgRating: 5.0,
          totalCount: 1,
          stars1: 0,
          stars2: 0,
          stars3: 0,
          stars4: 0,
          stars5: 1,
        },
      ]);

      const res = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${validTokenUserA}`)
        .send(validPayload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.targetId).toBe(targetEventId);
      expect(res.body.stats.mean).toBe(5);
      expect(res.body.stats.totalCount).toBe(1);

      expect(reviewEventPublisher.publishReviewCreated).toHaveBeenCalledWith({
        targetId: targetEventId,
        targetType: 'EVENT',
        rating: 5,
        aggregateAvg: 5.0,
      });
    });

    it('successfully creates review when authenticated via Gateway x-user-id header', async () => {
      (Review.findOne as jest.Mock).mockResolvedValue(null);
      (Review.create as jest.Mock).mockResolvedValue({
        _id: 'rev-002',
        userId: userA,
        ...validPayload,
      });
      (Review.aggregate as jest.Mock).mockResolvedValue([
        {
          _id: null,
          avgRating: 5.0,
          totalCount: 1,
          stars1: 0,
          stars2: 0,
          stars3: 0,
          stars4: 0,
          stars5: 1,
        },
      ]);

      const res = await request(app)
        .post('/api/reviews')
        .set('x-user-id', userA)
        .send(validPayload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('returns 409 Conflict if user has already reviewed the target', async () => {
      (Review.findOne as jest.Mock).mockResolvedValue({
        _id: 'existing-id',
        userId: userA,
        targetId: targetEventId,
      });

      const res = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${validTokenUserA}`)
        .send(validPayload);

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('User has already reviewed this target');
      expect(res.body.code).toBe('DUPLICATE_REVIEW');
    });

    it('returns 400 Bad Request on validation errors (rating > 5, invalid UUID format for EVENT)', async () => {
      const res = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${validTokenUserA}`)
        .send({
          targetId: 'invalid-uuid',
          targetType: 'EVENT',
          rating: 7,
          comment: 'Invalid',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
      expect(res.body.errors).toBeDefined();
    });
  });

  describe('GET /api/reviews/stats & GET /api/reviews/:targetId/stats (Statistical Aggregation)', () => {
    it('returns mean, total count, and distribution for target via query parameter', async () => {
      (Review.aggregate as jest.Mock).mockResolvedValue([
        {
          _id: null,
          avgRating: 4.5,
          totalCount: 4,
          stars1: 0,
          stars2: 0,
          stars3: 0,
          stars4: 2,
          stars5: 2,
        },
      ]);

      const res = await request(app)
        .get('/api/reviews/stats')
        .query({ targetId: targetEventId, targetType: 'EVENT' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual({
        targetId: targetEventId,
        targetType: 'EVENT',
        mean: 4.5,
        totalCount: 4,
        distribution: {
          1: 0,
          2: 0,
          3: 0,
          4: 2,
          5: 2,
        },
      });
    });

    it('returns stats via path parameter GET /api/reviews/:targetId/stats', async () => {
      (Review.aggregate as jest.Mock).mockResolvedValue([
        {
          _id: null,
          avgRating: 4.0,
          totalCount: 1,
          stars1: 0,
          stars2: 0,
          stars3: 0,
          stars4: 1,
          stars5: 0,
        },
      ]);

      const res = await request(app)
        .get(`/api/reviews/${targetHobbyId}/stats`)
        .query({ targetType: 'HOBBY' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.targetId).toBe(targetHobbyId);
      expect(res.body.data.mean).toBe(4.0);
    });

    it('returns 400 Bad Request when targetId query param is omitted in /api/reviews/stats', async () => {
      const res = await request(app).get('/api/reviews/stats');

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/reviews & GET /api/reviews/:id (Public Listing & Detail)', () => {
    it('lists reviews with pagination', async () => {
      const mockQuery = {
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([
          { _id: 'r1', rating: 5, comment: 'Nice!' },
          { _id: 'r2', rating: 4, comment: 'Good!' },
        ]),
      };
      (Review.find as jest.Mock).mockReturnValue(mockQuery);
      (Review.countDocuments as jest.Mock).mockResolvedValue(2);

      const res = await request(app)
        .get('/api/reviews')
        .query({ targetId: targetEventId, page: 1, limit: 10 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.pagination.total).toBe(2);
    });

    it('fetches review by ID', async () => {
      (Review.findById as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: 'r1', rating: 5 }),
      });

      const res = await request(app).get('/api/reviews/r1');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data._id).toBe('r1');
    });

    it('returns 404 when review is not found', async () => {
      (Review.findById as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const res = await request(app).get('/api/reviews/unknown-id');

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Health Probe & OpenAPI Swagger Documentation', () => {
    it('serves health probe at GET /health', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('review-service');
      expect(res.body.timestamp).toBeDefined();
    });

    it('serves readiness probe at GET /health/ready bounded under 200ms', async () => {
      const start = Date.now();
      const res = await request(app).get('/health/ready');
      const duration = Date.now() - start;

      expect(duration).toBeLessThanOrEqual(200);
      expect([200, 503]).toContain(res.status);
      expect(res.body.service).toBe('review-service');
      expect(res.body.checks).toBeDefined();
    });

    it('aliases /ready to /health/ready per PROJECT.md reconciliation', async () => {
      const res = await request(app).get('/ready');

      expect([200, 503]).toContain(res.status);
      expect(res.body.service).toBe('review-service');
      expect(res.body.checks).toBeDefined();
    });

    it('serves OpenAPI spec at GET /api/reviews/api-docs.json and /api-docs.json', async () => {
      const res1 = await request(app).get('/api/reviews/api-docs.json');
      expect(res1.status).toBe(200);
      expect(res1.body.openapi).toBe('3.0.0');
      expect(res1.body.info.title).toContain('Hoppy Review Service');

      const res2 = await request(app).get('/api-docs.json');
      expect(res2.status).toBe(200);
      expect(res2.body.openapi).toBe('3.0.0');
    });
  });
});
