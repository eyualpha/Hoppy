import { NextFunction, Request, Response } from 'express';

import { AppError } from '../services/app-error';
import { reviewService } from '../services/review.service';
import {
  createReviewSchema,
  getStatsQuerySchema,
  listReviewsQuerySchema,
} from '../validators/review.validator';

export class ReviewController {
  async createReview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createReviewSchema.parse(req.body);
      const userId = req.user?.userId;

      if (!userId) {
        throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
      }

      const result = await reviewService.createReview({
        userId,
        targetId: validated.targetId,
        targetType: validated.targetType,
        rating: validated.rating,
        title: validated.title,
        comment: validated.comment,
      });

      res.status(201).json({
        success: true,
        message: 'Review submitted successfully',
        data: result.review,
        stats: result.stats,
      });
    } catch (err) {
      next(err);
    }
  }

  async getStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = getStatsQuerySchema.parse(req.query);
      const stats = await reviewService.getStats(validated.targetId, validated.targetType);

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (err) {
      next(err);
    }
  }

  async getStatsByTargetId(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const targetId = req.params.targetId;
      const targetType = req.query.targetType as 'EVENT' | 'HOBBY' | undefined;

      if (!targetId || targetId.trim().length === 0) {
        throw new AppError('targetId parameter is required', 400, 'BAD_REQUEST');
      }

      const stats = await reviewService.getStats(targetId, targetType);

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (err) {
      next(err);
    }
  }

  async listReviews(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = listReviewsQuerySchema.parse(req.query);
      const result = await reviewService.listReviews(validated);

      res.status(200).json({
        success: true,
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  async getReviewById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const review = await reviewService.getReviewById(req.params.id);

      res.status(200).json({
        success: true,
        data: review,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const reviewController = new ReviewController();
