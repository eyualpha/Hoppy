import { Router } from 'express';

import { CategoryController } from '../controllers/category.controller';
import { asyncHandler } from '../middleware/async-handler';
import { internalAuthMiddleware } from '../middleware/internal-auth.middleware';

const router = Router();
const controller = new CategoryController();

router.get(
  '/',
  asyncHandler((req, res) => controller.list(req, res)),
);
router.get(
  '/:id',
  asyncHandler((req, res) => controller.getById(req, res)),
);
router.post(
  '/',
  internalAuthMiddleware,
  asyncHandler((req, res) => controller.create(req, res)),
);
router.patch(
  '/:id',
  internalAuthMiddleware,
  asyncHandler((req, res) => controller.update(req, res)),
);
router.delete(
  '/:id',
  internalAuthMiddleware,
  asyncHandler((req, res) => controller.delete(req, res)),
);

export default router;
