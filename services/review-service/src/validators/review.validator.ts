import { z } from 'zod';

import { TargetType } from '../models/Review';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONGO_OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

/**
 * Target Validation Policy:
 *
 * 1. Target Type:
 *    Must strictly be one of the supported domain entities: 'EVENT' or 'HOBBY'.
 *
 * 2. Target Identifier Format:
 *    - 'EVENT': Hoppy events are persisted in PostgreSQL with UUID primary keys.
 *      The targetId must be a valid UUID.
 *    - 'HOBBY': Hoppy hobbies are persisted in MongoDB with ObjectId identifiers
 *      and unique URL slugs. The targetId must be a valid 24-char hex ObjectId or alphanumeric slug.
 *
 * 3. Microservice Autonomy & Eventual Consistency:
 *    Review Service enforces syntactic and format boundaries locally without making synchronous
 *    HTTP RPC calls to downstream services (event-service or hobby-service). Synchronous coupling
 *    at write time impairs platform availability. Target entity updates (e.g. recalculating event
 *    average rating or hobby popularity) are fulfilled asynchronously via domain events (review.created).
 */
export function validateTargetFormat(
  targetId: string,
  targetType: TargetType,
): { valid: boolean; message?: string } {
  if (!targetId || typeof targetId !== 'string' || targetId.trim().length === 0) {
    return { valid: false, message: 'targetId must be a non-empty string' };
  }

  const trimmedId = targetId.trim();

  if (targetType === 'EVENT') {
    if (!UUID_REGEX.test(trimmedId)) {
      return { valid: false, message: 'Invalid targetId format for EVENT: must be a valid UUID' };
    }
  } else if (targetType === 'HOBBY') {
    if (!MONGO_OBJECT_ID_REGEX.test(trimmedId) && !SLUG_REGEX.test(trimmedId)) {
      return {
        valid: false,
        message: 'Invalid targetId format for HOBBY: must be a valid ObjectId hex string or slug',
      };
    }
  }

  return { valid: true };
}

export const createReviewSchema = z
  .object({
    targetId: z.string().trim().min(1, 'targetId is required'),
    targetType: z.enum(['EVENT', 'HOBBY'], {
      errorMap: () => ({ message: "targetType must be either 'EVENT' or 'HOBBY'" }),
    }),
    rating: z
      .number({ required_error: 'rating is required' })
      .int('rating must be an integer')
      .min(1, 'rating must be at least 1')
      .max(5, 'rating must be at most 5'),
    title: z.string().trim().max(120, 'title must not exceed 120 characters').optional(),
    comment: z
      .string({ required_error: 'comment is required' })
      .trim()
      .min(1, 'comment is required')
      .max(2000, 'comment must not exceed 2000 characters'),
  })
  .superRefine((data, ctx) => {
    const targetCheck = validateTargetFormat(data.targetId, data.targetType);
    if (!targetCheck.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetId'],
        message: targetCheck.message,
      });
    }
  });

export const getStatsQuerySchema = z.object({
  targetId: z.string().trim().min(1, 'targetId query parameter is required'),
  targetType: z.enum(['EVENT', 'HOBBY']).optional(),
});

export const listReviewsQuerySchema = z.object({
  targetId: z.string().trim().optional(),
  targetType: z.enum(['EVENT', 'HOBBY']).optional(),
  userId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type GetStatsQueryInput = z.infer<typeof getStatsQuerySchema>;
export type ListReviewsQueryInput = z.infer<typeof listReviewsQuerySchema>;
