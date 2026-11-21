import { Router } from 'express';

import { EventController } from '../controllers/event.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();
const controller = new EventController();

router.post('/', authMiddleware, (req, res, next) => controller.create(req, res, next));
router.get('/', (req, res, next) => controller.list(req, res, next));
router.get('/:id', (req, res, next) => controller.get(req, res, next));
router.patch('/:id', authMiddleware, (req, res, next) => controller.update(req, res, next));
router.post('/:id/cancel', authMiddleware, (req, res, next) => controller.cancel(req, res, next));
router.delete('/:id', authMiddleware, (req, res, next) => controller.cancel(req, res, next));

export default router;
