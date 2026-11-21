import { Router } from 'express';

import { EventController } from '../controllers/event.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();
const controller = new EventController();

// Create and List
router.post('/', authMiddleware, (req, res, next) => controller.create(req, res, next));
router.get('/', (req, res, next) => controller.list(req, res, next));

// Geospatial search: MUST be defined before /:id so Express does not treat 'nearby' as an ID
router.get('/nearby', (req, res, next) => controller.nearby(req, res, next));

// Event detail, update, cancellation
router.get('/:id', (req, res, next) => controller.get(req, res, next));
router.patch('/:id', authMiddleware, (req, res, next) => controller.update(req, res, next));
router.post('/:id/cancel', authMiddleware, (req, res, next) => controller.cancel(req, res, next));
router.delete('/:id', authMiddleware, (req, res, next) => controller.cancel(req, res, next));

// RSVP endpoints: supports both plural (/rsvps) and singular (/rsvp)
router.post('/:id/rsvps', authMiddleware, (req, res, next) =>
  controller.createRsvp(req, res, next),
);
router.post('/:id/rsvp', authMiddleware, (req, res, next) => controller.createRsvp(req, res, next));
router.delete('/:id/rsvps', authMiddleware, (req, res, next) =>
  controller.deleteRsvp(req, res, next),
);
router.delete('/:id/rsvp', authMiddleware, (req, res, next) =>
  controller.deleteRsvp(req, res, next),
);
router.get('/:id/rsvps', (req, res, next) => controller.listRsvps(req, res, next));
router.get('/:id/rsvps/me', authMiddleware, (req, res, next) =>
  controller.getUserRsvp(req, res, next),
);
router.get('/:id/rsvp', authMiddleware, (req, res, next) => controller.getUserRsvp(req, res, next));

export default router;
