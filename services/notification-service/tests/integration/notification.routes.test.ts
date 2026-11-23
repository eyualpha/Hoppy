import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';

import app from '../../src/app';
import { config } from '../../src/config';
import { Notification } from '../../src/models/Notification';

jest.mock('../../src/models/Notification', () => ({
  Notification: {
    find: jest.fn(),
    countDocuments: jest.fn(),
    findById: jest.fn(),
    updateMany: jest.fn(),
  },
}));

describe('Notification Service — In-App Inbox HTTP Routes Integration (HOPPY-20)', () => {
  const secret = config.jwtAccessSecret;
  const userA = 'user-uuid-1111';
  const userB = 'user-uuid-2222';

  const validTokenUserA = jwt.sign({ userId: userA, email: 'usera@example.com' }, secret, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });

  const validTokenUserB = jwt.sign({ userId: userB, email: 'userb@example.com' }, secret, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/notifications (Listing & Pagination)', () => {
    function mockFindQuery(items: unknown[] = []) {
      const query = {
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(items),
      };
      (Notification.find as jest.Mock).mockReturnValue(query);
      return query;
    }

    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/notifications');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Authentication required');
    });

    it('rejects invalid or expired Bearer token with 401', async () => {
      const res = await request(app)
        .get('/api/notifications')
        .set('Authorization', 'Bearer invalid.token.signature');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Invalid or expired access token');
    });

    it('returns paginated notifications and unreadCount when authenticated with Bearer token', async () => {
      const mockNotifications = [
        {
          _id: new mongoose.Types.ObjectId().toHexString(),
          userId: userA,
          type: 'WELCOME',
          title: 'Welcome to Hoppy! 🐇',
          message: 'Explore hobbies matching your interests',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ];

      mockFindQuery(mockNotifications);
      (Notification.countDocuments as jest.Mock)
        .mockResolvedValueOnce(1) // total
        .mockResolvedValueOnce(1); // unreadCount

      const res = await request(app)
        .get('/api/notifications?page=1&limit=10')
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.notifications).toHaveLength(1);
      expect(res.body.data.unreadCount).toBe(1);
      expect(res.body.data.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        pages: 1,
      });
      expect(Notification.find).toHaveBeenCalledWith({ userId: userA });
    });

    it('accepts gateway-injected x-user-id header', async () => {
      mockFindQuery([]);
      (Notification.countDocuments as jest.Mock).mockResolvedValue(0);

      const res = await request(app).get('/api/notifications').set('x-user-id', userA);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Notification.find).toHaveBeenCalledWith({ userId: userA });
    });

    it('filters by isRead=false when query parameter is provided', async () => {
      mockFindQuery([]);
      (Notification.countDocuments as jest.Mock).mockResolvedValue(0);

      const res = await request(app)
        .get('/api/notifications?isRead=false')
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(200);
      expect(Notification.find).toHaveBeenCalledWith({ userId: userA, isRead: false });
    });

    it('filters by isRead=true when query parameter is provided', async () => {
      mockFindQuery([]);
      (Notification.countDocuments as jest.Mock).mockResolvedValue(0);

      const res = await request(app)
        .get('/api/notifications?isRead=true')
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(200);
      expect(Notification.find).toHaveBeenCalledWith({ userId: userA, isRead: true });
    });
  });

  describe('PATCH /api/notifications/:id/read (Mark Single Read)', () => {
    it('returns 401 when unauthenticated', async () => {
      const validId = new mongoose.Types.ObjectId().toHexString();
      const res = await request(app).patch(`/api/notifications/${validId}/read`);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('returns 400 when :id is not a valid ObjectId', async () => {
      const res = await request(app)
        .patch('/api/notifications/invalid-not-an-id/read')
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Invalid notification ID');
    });

    it('returns 404 when notification does not exist', async () => {
      const nonExistentId = new mongoose.Types.ObjectId().toHexString();
      (Notification.findById as jest.Mock).mockResolvedValue(null);

      const res = await request(app)
        .patch(`/api/notifications/${nonExistentId}/read`)
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Notification not found');
    });

    it('returns 403 Forbidden when user attempts to mark another user notification as read', async () => {
      const validId = new mongoose.Types.ObjectId().toHexString();
      // Notification belongs to User B
      (Notification.findById as jest.Mock).mockResolvedValue({
        _id: validId,
        userId: userB,
        isRead: false,
      });

      // User A attempts to mutate User B's notification
      const res = await request(app)
        .patch(`/api/notifications/${validId}/read`)
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Forbidden');
    });

    it('allows owner User B to mark their own notification as read using valid token', async () => {
      const validId = new mongoose.Types.ObjectId().toHexString();
      const mockDoc = {
        _id: validId,
        userId: userB,
        isRead: false,
        save: jest.fn().mockResolvedValue(true),
      };
      (Notification.findById as jest.Mock).mockResolvedValue(mockDoc);

      const res = await request(app)
        .patch(`/api/notifications/${validId}/read`)
        .set('Authorization', `Bearer ${validTokenUserB}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockDoc.isRead).toBe(true);
    });

    it('successfully marks owned notification as read', async () => {
      const validId = new mongoose.Types.ObjectId().toHexString();
      const mockDoc = {
        _id: validId,
        userId: userA,
        title: 'Event Cancelled',
        isRead: false,
        save: jest.fn().mockResolvedValue(true),
      };
      (Notification.findById as jest.Mock).mockResolvedValue(mockDoc);

      const res = await request(app)
        .patch(`/api/notifications/${validId}/read`)
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockDoc.isRead).toBe(true);
      expect(mockDoc.save).toHaveBeenCalled();
      expect(res.body.data.notification.isRead).toBe(true);
    });
  });

  describe('PATCH /api/notifications/read-all (Batch Mark Read)', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await request(app).patch('/api/notifications/read-all');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('batch marks all unread notifications for the authenticated user only', async () => {
      (Notification.updateMany as jest.Mock).mockResolvedValue({ modifiedCount: 7 });

      const res = await request(app)
        .patch('/api/notifications/read-all')
        .set('Authorization', `Bearer ${validTokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.modifiedCount).toBe(7);
      expect(Notification.updateMany).toHaveBeenCalledWith(
        { userId: userA, isRead: false },
        { $set: { isRead: true } },
      );
    });
  });

  describe('OpenAPI / Swagger Documentation & Health', () => {
    it('GET /api/notifications/api-docs.json serves valid OpenAPI 3.0 specification', async () => {
      const res = await request(app).get('/api/notifications/api-docs.json');

      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe('3.0.3');
      expect(res.body.info.title).toContain('Hoppy Notification Service API');
      expect(res.body.paths['/api/notifications']).toBeDefined();
      expect(res.body.paths['/api/notifications/{id}/read']).toBeDefined();
      expect(res.body.paths['/api/notifications/read-all']).toBeDefined();
    });

    it('GET /api-docs.json serves raw spec on direct path', async () => {
      const res = await request(app).get('/api-docs.json');

      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe('3.0.3');
    });

    it('GET /health returns 200 with service health payload', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(res.body.service).toBe('notification-service');
      expect(res.body.database).toBeDefined();
    });

    it('GET /health/ready returns readiness response bounded under 200ms', async () => {
      const start = Date.now();
      const res = await request(app).get('/health/ready');
      const duration = Date.now() - start;

      expect(duration).toBeLessThanOrEqual(200);
      expect([200, 503]).toContain(res.status);
      expect(res.body.service).toBe('notification-service');
      expect(res.body.checks).toBeDefined();
    });

    it('GET /ready aliases /health/ready per PROJECT.md reconciliation', async () => {
      const res = await request(app).get('/ready');

      expect([200, 503]).toContain(res.status);
      expect(res.body.service).toBe('notification-service');
      expect(res.body.checks).toBeDefined();
    });
  });
});
