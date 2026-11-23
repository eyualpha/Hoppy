import { OutboxEvent } from '../../src/models/OutboxEvent';
import { Review } from '../../src/models/Review';

describe('Review Service Data Models & Schema Verification', () => {
  describe('Review Mongoose Schema', () => {
    it('enforces timestamps', () => {
      expect(Review.schema.options.timestamps).toBe(true);
    });

    it('enforces compound unique index on (userId, targetId, targetType)', () => {
      const indexes = Review.schema.indexes();
      expect(indexes).toContainEqual([
        { userId: 1, targetId: 1, targetType: 1 },
        expect.objectContaining({ unique: true }),
      ]);
    });

    it('indexes (targetId, targetType) for query and statistical aggregation performance', () => {
      const indexes = Review.schema.indexes();
      expect(indexes).toContainEqual([{ targetId: 1, targetType: 1 }, expect.any(Object)]);
    });

    it('defines required fields, targetType enum, and rating bounds (1 to 5)', () => {
      expect(Review.schema.path('userId').options.required).toBe(true);
      expect(Review.schema.path('targetId').options.required).toBe(true);
      expect(Review.schema.path('comment').options.required).toBe(true);

      const targetTypePath = Review.schema.path('targetType');
      expect(targetTypePath.options.required).toBe(true);
      expect(targetTypePath.options.enum).toEqual(['EVENT', 'HOBBY']);

      const ratingPath = Review.schema.path('rating');
      expect(ratingPath.options.required).toBe(true);
      expect(ratingPath.options.min).toBe(1);
      expect(ratingPath.options.max).toBe(5);
    });
  });

  describe('OutboxEvent Mongoose Schema', () => {
    it('indexes publishedAt and createdAt for polling unpublished events', () => {
      const indexes = OutboxEvent.schema.indexes();
      expect(indexes).toContainEqual([{ publishedAt: 1, createdAt: 1 }, expect.any(Object)]);
    });

    it('defines required fields and default null for publishedAt', () => {
      expect(OutboxEvent.schema.path('eventId').options.required).toBe(true);
      expect(OutboxEvent.schema.path('eventType').options.required).toBe(true);
      expect(OutboxEvent.schema.path('payload').options.required).toBe(true);
      expect(OutboxEvent.schema.path('publishedAt').options.default).toBeNull();
    });
  });
});
