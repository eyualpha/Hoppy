import { reviewEventPublisher } from '../events/review-publisher';
import { IReview, Review, TargetType } from '../models/Review';

import { AppError } from './app-error';

export interface RatingDistribution {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
}

export interface ReviewStats {
  targetId: string;
  targetType: TargetType | null;
  mean: number;
  totalCount: number;
  distribution: RatingDistribution;
}

export interface CreateReviewParams {
  userId: string;
  targetId: string;
  targetType: TargetType;
  rating: number;
  title?: string;
  comment: string;
}

export interface ListReviewsParams {
  targetId?: string;
  targetType?: TargetType;
  userId?: string;
  page: number;
  limit: number;
}

export interface PaginatedReviews {
  items: IReview[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class ReviewService {
  async createReview(params: CreateReviewParams): Promise<{ review: IReview; stats: ReviewStats }> {
    const { userId, targetId, targetType, rating, title, comment } = params;

    // 1. Guard against duplicate review (one review per user per target entity)
    const existing = await Review.findOne({ userId, targetId, targetType });
    if (existing) {
      throw new AppError('User has already reviewed this target', 409, 'DUPLICATE_REVIEW');
    }

    // 2. Persist the review
    const review = await Review.create({
      userId,
      targetId,
      targetType,
      rating,
      title,
      comment,
    });

    // 3. Compute new statistical aggregates
    const stats = await this.getStats(targetId, targetType);

    // 4. Calculate updated mean (rounded to 2 decimal places, bounded 1-5)
    const aggregateAvg = Number(stats.mean.toFixed(2));

    // 5. Reliably publish versioned review.created event via outbox pattern
    await reviewEventPublisher.publishReviewCreated({
      targetId,
      targetType,
      rating,
      aggregateAvg,
    });

    return { review, stats };
  }

  async getStats(targetId: string, targetType?: TargetType): Promise<ReviewStats> {
    const matchQuery: Record<string, unknown> = { targetId };
    if (targetType) {
      matchQuery.targetType = targetType;
    }

    const aggregationResult = await Review.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: null,
          avgRating: { $avg: '$rating' },
          totalCount: { $sum: 1 },
          stars1: { $sum: { $cond: [{ $eq: ['$rating', 1] }, 1, 0] } },
          stars2: { $sum: { $cond: [{ $eq: ['$rating', 2] }, 1, 0] } },
          stars3: { $sum: { $cond: [{ $eq: ['$rating', 3] }, 1, 0] } },
          stars4: { $sum: { $cond: [{ $eq: ['$rating', 4] }, 1, 0] } },
          stars5: { $sum: { $cond: [{ $eq: ['$rating', 5] }, 1, 0] } },
        },
      },
    ]);

    if (!aggregationResult || aggregationResult.length === 0) {
      return {
        targetId,
        targetType: targetType || null,
        mean: 0,
        totalCount: 0,
        distribution: {
          1: 0,
          2: 0,
          3: 0,
          4: 0,
          5: 0,
        },
      };
    }

    const row = aggregationResult[0];
    const mean = Math.round((row.avgRating || 0) * 100) / 100;

    return {
      targetId,
      targetType: targetType || null,
      mean,
      totalCount: row.totalCount || 0,
      distribution: {
        1: row.stars1 || 0,
        2: row.stars2 || 0,
        3: row.stars3 || 0,
        4: row.stars4 || 0,
        5: row.stars5 || 0,
      },
    };
  }

  async listReviews(params: ListReviewsParams): Promise<PaginatedReviews> {
    const { targetId, targetType, userId, page, limit } = params;

    const query: Record<string, unknown> = {};
    if (targetId) query.targetId = targetId;
    if (targetType) query.targetType = targetType;
    if (userId) query.userId = userId;

    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      Review.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      Review.countDocuments(query),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async getReviewById(id: string): Promise<IReview> {
    const review = await Review.findById(id).exec();
    if (!review) {
      throw new AppError('Review not found', 404, 'NOT_FOUND');
    }
    return review;
  }
}

export const reviewService = new ReviewService();
