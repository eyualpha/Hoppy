import { reviewEventPublisher } from '../../src/events/review-publisher';
import { Review } from '../../src/models/Review';
import { ReviewService } from '../../src/services/review.service';

jest.mock('../../src/models/Review');
jest.mock('../../src/events/review-publisher', () => ({
  reviewEventPublisher: {
    publishReviewCreated: jest.fn().mockResolvedValue({ eventId: 'mock-event-id' }),
  },
}));

describe('ReviewService Unit Tests', () => {
  let service: ReviewService;
  const targetId = '123e4567-e89b-12d3-a456-426614174000';
  const targetType = 'EVENT' as const;
  const userId = 'user-uuid-1111';

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ReviewService();
  });

  describe('getStats', () => {
    it('returns empty distribution and 0 mean when no reviews exist', async () => {
      (Review.aggregate as jest.Mock).mockResolvedValue([]);

      const stats = await service.getStats(targetId, targetType);

      expect(stats.targetId).toBe(targetId);
      expect(stats.targetType).toBe(targetType);
      expect(stats.mean).toBe(0);
      expect(stats.totalCount).toBe(0);
      expect(stats.distribution).toEqual({
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
      });
    });

    it('calculates mean, total count, and distribution correctly from aggregation result', async () => {
      (Review.aggregate as jest.Mock).mockResolvedValue([
        {
          _id: null,
          avgRating: 4.33333333,
          totalCount: 6,
          stars1: 0,
          stars2: 0,
          stars3: 1,
          stars4: 2,
          stars5: 3,
        },
      ]);

      const stats = await service.getStats(targetId, targetType);

      expect(stats.mean).toBe(4.33);
      expect(stats.totalCount).toBe(6);
      expect(stats.distribution).toEqual({
        1: 0,
        2: 0,
        3: 1,
        4: 2,
        5: 3,
      });
    });
  });

  describe('createReview', () => {
    it('creates review, calculates aggregates, and reliably publishes review.created event', async () => {
      // 1. No existing review
      (Review.findOne as jest.Mock).mockResolvedValue(null);

      // 2. Created review doc
      const createdReviewDoc = {
        _id: 'review-id-123',
        userId,
        targetId,
        targetType,
        rating: 5,
        title: 'Great climbing!',
        comment: 'Loved the instructor.',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      (Review.create as jest.Mock).mockResolvedValue(createdReviewDoc);

      // 3. Stats aggregation return
      (Review.aggregate as jest.Mock).mockResolvedValue([
        {
          _id: null,
          avgRating: 5.0,
          totalCount: 1,
          stars1: 0,
          stars2: 0,
          stars3: 0,
          stars4: 0,
          stars5: 1,
        },
      ]);

      const result = await service.createReview({
        userId,
        targetId,
        targetType,
        rating: 5,
        title: 'Great climbing!',
        comment: 'Loved the instructor.',
      });

      expect(result.review).toEqual(createdReviewDoc);
      expect(result.stats.mean).toBe(5);
      expect(result.stats.totalCount).toBe(1);

      // Verify event publishing payload with shared agreed field names
      expect(reviewEventPublisher.publishReviewCreated).toHaveBeenCalledWith({
        targetId,
        targetType,
        rating: 5,
        aggregateAvg: 5.0,
      });
    });

    it('rejects duplicate review with 409 Conflict error', async () => {
      (Review.findOne as jest.Mock).mockResolvedValue({ _id: 'existing-review-id' });

      await expect(
        service.createReview({
          userId,
          targetId,
          targetType,
          rating: 4,
          comment: 'Duplicate attempt',
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        errorCode: 'DUPLICATE_REVIEW',
        message: 'User has already reviewed this target',
      });

      expect(Review.create).not.toHaveBeenCalled();
      expect(reviewEventPublisher.publishReviewCreated).not.toHaveBeenCalled();
    });
  });

  describe('listReviews & getReviewById', () => {
    it('paginates reviews and calculates totalPages', async () => {
      const mockQuery = {
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ _id: 'rev-1' }, { _id: 'rev-2' }]),
      };
      (Review.find as jest.Mock).mockReturnValue(mockQuery);
      (Review.countDocuments as jest.Mock).mockResolvedValue(25);

      const result = await service.listReviews({
        targetId,
        page: 2,
        limit: 10,
      });

      expect(result.items).toHaveLength(2);
      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      });
      expect(mockQuery.skip).toHaveBeenCalledWith(10);
      expect(mockQuery.limit).toHaveBeenCalledWith(10);
    });

    it('throws 404 when getReviewById does not find a review', async () => {
      (Review.findById as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(service.getReviewById('unknown-id')).rejects.toMatchObject({
        statusCode: 404,
        errorCode: 'NOT_FOUND',
      });
    });
  });
});
