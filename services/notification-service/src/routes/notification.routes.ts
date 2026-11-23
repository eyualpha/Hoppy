import { Router } from 'express';

import { NotificationController } from '../controllers/notification.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();
const controller = new NotificationController();

// Paginated inbox listing
router.get('/', authMiddleware, (req, res, next) => controller.list(req, res, next));

// Batch mark all as read (defined before /:id/read so 'read-all' is not treated as an ID)
router.patch('/read-all', authMiddleware, (req, res, next) =>
  controller.markAllRead(req, res, next),
);

// Mark single notification as read
router.patch('/:id/read', authMiddleware, (req, res, next) => controller.markRead(req, res, next));

export default router;
