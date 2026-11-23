import mongoose from 'mongoose';

import { Notification } from '../../src/models/Notification';
import { AppError } from '../../src/services/app-error';
import { NotificationService } from '../../src/services/notification.service';

jest.mock('../../src/models/Notification', () => ({
  Notification: {
    find: jest.fn(),
    countDocuments: jest.fn(),
    findById: jest.fn(),
    updateMany: jest.fn(),
  },
}));

describe('NotificationService (Unit Tests)', () => {
  let service: NotificationService;

  beforeEach(() => {
    service = new NotificationService();
    jest.clearAllMocks();
  });

  describe('getNotifications', () => {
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

    it('requires authentication and throws 401 AppError when userId is empty', async () => {
      await expect(service.getNotifications('')).rejects.toThrow(AppError);
      await expect(service.getNotifications('')).rejects.toMatchObject({
        statusCode: 401,
        code: 'UNAUTHENTICATED',
      });
    });

    it('retrieves paginated notifications and unread count for the authenticated user', async () => {
      const mockItems = [
        { _id: '1', userId: 'user-1', title: 'Notif 1', isRead: false },
        { _id: '2', userId: 'user-1', title: 'Notif 2', isRead: true },
      ];
      mockFindQuery(mockItems);
      (Notification.countDocuments as jest.Mock)
        .mockResolvedValueOnce(2) // Total matching filter
        .mockResolvedValueOnce(1); // Unread count

      const result = await service.getNotifications('user-1', { page: 1, limit: 10 });

      expect(Notification.find).toHaveBeenCalledWith({ userId: 'user-1' });
      expect(result.notifications).toEqual(mockItems);
      expect(result.unreadCount).toBe(1);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 2,
        pages: 1,
      });
    });

    it('filters by isRead when boolean parameter is provided', async () => {
      mockFindQuery([]);
      (Notification.countDocuments as jest.Mock).mockResolvedValueOnce(0).mockResolvedValueOnce(5);

      await service.getNotifications('user-1', { isRead: false });

      expect(Notification.find).toHaveBeenCalledWith({ userId: 'user-1', isRead: false });
    });

    it('caps limit at 100 and enforces minimum page of 1', async () => {
      const query = mockFindQuery([]);
      (Notification.countDocuments as jest.Mock).mockResolvedValue(0);

      await service.getNotifications('user-1', { page: -5, limit: 500 });

      expect(query.skip).toHaveBeenCalledWith(0); // (1 - 1) * 100
      expect(query.limit).toHaveBeenCalledWith(100);
    });
  });

  describe('markAsRead', () => {
    it('throws 400 AppError when ID is not a valid MongoDB ObjectId', async () => {
      await expect(service.markAsRead('user-1', 'invalid-hex-id')).rejects.toMatchObject({
        statusCode: 400,
        code: 'INVALID_ID',
      });
    });

    it('throws 404 AppError when notification does not exist', async () => {
      const validId = new mongoose.Types.ObjectId().toHexString();
      (Notification.findById as jest.Mock).mockResolvedValue(null);

      await expect(service.markAsRead('user-1', validId)).rejects.toMatchObject({
        statusCode: 404,
        code: 'NOT_FOUND',
      });
    });

    it('throws 403 Forbidden when user attempts to mark another user notification as read', async () => {
      const validId = new mongoose.Types.ObjectId().toHexString();
      (Notification.findById as jest.Mock).mockResolvedValue({
        _id: validId,
        userId: 'user-owner',
        isRead: false,
      });

      await expect(service.markAsRead('user-attacker', validId)).rejects.toMatchObject({
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    });

    it('successfully marks owned unread notification as read and saves', async () => {
      const validId = new mongoose.Types.ObjectId().toHexString();
      const mockDoc = {
        _id: validId,
        userId: 'user-1',
        isRead: false,
        save: jest.fn().mockResolvedValue(true),
      };
      (Notification.findById as jest.Mock).mockResolvedValue(mockDoc);

      const result = await service.markAsRead('user-1', validId);

      expect(mockDoc.isRead).toBe(true);
      expect(mockDoc.save).toHaveBeenCalled();
      expect(result._id).toBe(validId);
    });
  });

  describe('markAllAsRead', () => {
    it('throws 401 when unauthenticated', async () => {
      await expect(service.markAllAsRead('')).rejects.toMatchObject({
        statusCode: 401,
        code: 'UNAUTHENTICATED',
      });
    });

    it('updates all unread notifications belonging to the user', async () => {
      (Notification.updateMany as jest.Mock).mockResolvedValue({ modifiedCount: 4 });

      const result = await service.markAllAsRead('user-1');

      expect(Notification.updateMany).toHaveBeenCalledWith(
        { userId: 'user-1', isRead: false },
        { $set: { isRead: true } },
      );
      expect(result.modifiedCount).toBe(4);
    });
  });
});
