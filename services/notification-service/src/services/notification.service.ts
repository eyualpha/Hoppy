import mongoose from 'mongoose';

import { INotification, Notification } from '../models/Notification';

import { AppError } from './app-error';

export interface NotificationQueryOptions {
  page?: number;
  limit?: number;
  isRead?: boolean;
}

export interface PaginatedNotificationsResult {
  notifications: INotification[];
  unreadCount: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export class NotificationService {
  async getNotifications(
    userId: string,
    options: NotificationQueryOptions = {},
  ): Promise<PaginatedNotificationsResult> {
    if (!userId) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = { userId };
    if (typeof options.isRead === 'boolean') {
      filter.isRead = options.isRead;
    }

    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ userId, isRead: false }),
    ]);

    return {
      notifications: notifications as unknown as INotification[],
      unreadCount,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async markAsRead(userId: string, notificationId: string): Promise<INotification> {
    if (!userId) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
      throw new AppError('Invalid notification ID', 400, 'INVALID_ID');
    }

    const notification = await Notification.findById(notificationId);
    if (!notification) {
      throw new AppError('Notification not found', 404, 'NOT_FOUND');
    }

    if (notification.userId !== userId) {
      throw new AppError(
        "Forbidden: Cannot access or mutate another user's notification",
        403,
        'FORBIDDEN',
      );
    }

    if (!notification.isRead) {
      notification.isRead = true;
      await notification.save();
    }

    return notification;
  }

  async markAllAsRead(userId: string): Promise<{ modifiedCount: number }> {
    if (!userId) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    const result = await Notification.updateMany(
      { userId, isRead: false },
      { $set: { isRead: true } },
    );

    return { modifiedCount: result.modifiedCount };
  }
}
