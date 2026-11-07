import { z } from 'zod';

import { DIFFICULTY_LEVELS } from '../models/Hobby';
import { AppError } from '../services/app-error';

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Expected a MongoDB object ID');
const slug = z
  .string()
  .trim()
  .min(1)
  .max(140)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must contain lowercase letters, numbers, and hyphens');

export const categoryCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    slug: slug.optional(),
    description: z.string().trim().max(1000).optional(),
    icon: z.string().trim().min(1).max(100).optional(),
    parentCategory: objectId.nullable().optional(),
  })
  .strict();

export const categoryUpdateSchema = categoryCreateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const hobbyCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    slug: slug.optional(),
    description: z.string().trim().min(1).max(5000),
    category: objectId,
    tags: z.array(z.string().trim().min(1).max(40)).max(50).optional(),
    difficulty: z.enum(DIFFICULTY_LEVELS).optional(),
    imageUrl: z.string().trim().url().max(2048).optional(),
    popularity: z.number().finite().min(0).optional(),
  })
  .strict();

export const hobbyUpdateSchema = hobbyCreateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const hobbyListQuerySchema = z
  .object({
    category: objectId.optional(),
    difficulty: z.enum(DIFFICULTY_LEVELS).optional(),
    tag: z.string().trim().min(1).max(40).optional(),
    search: z.string().trim().min(1).max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

export const categoryListQuerySchema = z
  .object({
    parentId: z.union([objectId, z.literal('root')]).optional(),
  })
  .strict();

export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;
export type HobbyCreateInput = z.infer<typeof hobbyCreateSchema>;
export type HobbyUpdateInput = z.infer<typeof hobbyUpdateSchema>;
export type HobbyListQuery = z.infer<typeof hobbyListQuerySchema>;

export function slugify(value: string): string {
  const generated = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (!generated) {
    throw new AppError(
      'Name must contain at least one letter or number to generate a slug',
      400,
      'INVALID_SLUG',
    );
  }
  return generated;
}
