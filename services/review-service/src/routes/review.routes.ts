import { Router } from 'express';

import { reviewController } from '../controllers/review.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();

// Statistical aggregation routes (public)
router.get('/stats', (req, res, next) => void reviewController.getStats(req, res, next));
router.get(
  '/:targetId/stats',
  (req, res, next) => void reviewController.getStatsByTargetId(req, res, next),
);

// Review submission (authenticated)
router.post(
  '/',
  authMiddleware,
  (req, res, next) => void reviewController.createReview(req, res, next),
);

// Review listing and query (public)
router.get('/', (req, res, next) => void reviewController.listReviews(req, res, next));
router.get('/:id', (req, res, next) => void reviewController.getReviewById(req, res, next));

export default router;
