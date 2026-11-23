import { NextFunction, Request, Response } from 'express';

import { NotificationService } from '../services/notification.service';

export class NotificationController {
  constructor(private readonly notificationService = new NotificationService()) {}

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId;
      const page = req.query.page ? parseInt(req.query.page as string, 10) : undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
      let isRead: boolean | undefined = undefined;
      if (req.query.isRead !== undefined) {
        if (req.query.isRead === 'true') isRead = true;
        else if (req.query.isRead === 'false') isRead = false;
      }

      const result = await this.notificationService.getNotifications(userId, {
        page: Number.isNaN(page) ? undefined : page,
        limit: Number.isNaN(limit) ? undefined : limit,
        isRead,
      });

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async markRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId;
      const notification = await this.notificationService.markAsRead(userId, req.params.id);

      res.status(200).json({
        success: true,
        message: 'Notification marked as read',
        data: { notification },
      });
    } catch (error) {
      next(error);
    }
  }

  async markAllRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId;
      const result = await this.notificationService.markAllAsRead(userId);

      res.status(200).json({
        success: true,
        message: 'All notifications marked as read',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
