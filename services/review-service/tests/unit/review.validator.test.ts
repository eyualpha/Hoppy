import {
  createReviewSchema,
  getStatsQuerySchema,
  listReviewsQuerySchema,
  validateTargetFormat,
} from '../../src/validators/review.validator';

describe('Review Service Validators & Target Validation Policy', () => {
  const validEventUuid = '123e4567-e89b-12d3-a456-426614174000';
  const validHobbyObjectId = '507f1f77bcf86cd799439011';
  const validHobbySlug = 'rock-climbing-101';

  describe('validateTargetFormat', () => {
    it('accepts valid UUID for EVENT targetType', () => {
      const result = validateTargetFormat(validEventUuid, 'EVENT');
      expect(result.valid).toBe(true);
    });

    it('rejects non-UUID targetId for EVENT targetType', () => {
      const result = validateTargetFormat('not-a-uuid', 'EVENT');
      expect(result.valid).toBe(false);
      expect(result.message).toContain('must be a valid UUID');
    });

    it('accepts valid 24-hex ObjectId for HOBBY targetType', () => {
      const result = validateTargetFormat(validHobbyObjectId, 'HOBBY');
      expect(result.valid).toBe(true);
    });

    it('accepts valid alphanumeric slug for HOBBY targetType', () => {
      const result = validateTargetFormat(validHobbySlug, 'HOBBY');
      expect(result.valid).toBe(true);
    });

    it('rejects invalid format for HOBBY targetType', () => {
      const result = validateTargetFormat('invalid slug with spaces!!', 'HOBBY');
      expect(result.valid).toBe(false);
      expect(result.message).toContain('must be a valid ObjectId hex string or slug');
    });
  });

  describe('createReviewSchema', () => {
    it('accepts valid review submission payload for EVENT', () => {
      const payload = {
        targetId: validEventUuid,
        targetType: 'EVENT',
        rating: 5,
        title: 'Outstanding event!',
        comment: 'We had an amazing time and learned a lot.',
      };

      const parsed = createReviewSchema.parse(payload);
      expect(parsed.targetId).toBe(validEventUuid);
      expect(parsed.targetType).toBe('EVENT');
      expect(parsed.rating).toBe(5);
      expect(parsed.title).toBe('Outstanding event!');
    });

    it('accepts valid review submission payload for HOBBY without title', () => {
      const payload = {
        targetId: validHobbyObjectId,
        targetType: 'HOBBY',
        rating: 4,
        comment: 'Great hobby for beginners.',
      };

      const parsed = createReviewSchema.parse(payload);
      expect(parsed.targetId).toBe(validHobbyObjectId);
      expect(parsed.targetType).toBe('HOBBY');
      expect(parsed.rating).toBe(4);
      expect(parsed.title).toBeUndefined();
    });

    it('rejects rating below 1', () => {
      expect(() =>
        createReviewSchema.parse({
          targetId: validEventUuid,
          targetType: 'EVENT',
          rating: 0,
          comment: 'Too low',
        }),
      ).toThrow();
    });

    it('rejects rating above 5', () => {
      expect(() =>
        createReviewSchema.parse({
          targetId: validEventUuid,
          targetType: 'EVENT',
          rating: 6,
          comment: 'Too high',
        }),
      ).toThrow();
    });

    it('rejects non-integer rating (e.g. 4.5)', () => {
      expect(() =>
        createReviewSchema.parse({
          targetId: validEventUuid,
          targetType: 'EVENT',
          rating: 4.5,
          comment: 'Fractional rating',
        }),
      ).toThrow();
    });

    it('rejects empty or whitespace comment', () => {
      expect(() =>
        createReviewSchema.parse({
          targetId: validEventUuid,
          targetType: 'EVENT',
          rating: 3,
          comment: '   ',
        }),
      ).toThrow();
    });

    it('rejects unsupported targetType', () => {
      expect(() =>
        createReviewSchema.parse({
          targetId: validEventUuid,
          targetType: 'USER',
          rating: 3,
          comment: 'Unsupported target type',
        }),
      ).toThrow();
    });
  });

  describe('getStatsQuerySchema & listReviewsQuerySchema', () => {
    it('validates required targetId in getStatsQuerySchema', () => {
      const parsed = getStatsQuerySchema.parse({ targetId: validEventUuid, targetType: 'EVENT' });
      expect(parsed.targetId).toBe(validEventUuid);
      expect(parsed.targetType).toBe('EVENT');
    });

    it('defaults pagination in listReviewsQuerySchema', () => {
      const parsed = listReviewsQuerySchema.parse({});
      expect(parsed.page).toBe(1);
      expect(parsed.limit).toBe(20);
    });
  });
});
