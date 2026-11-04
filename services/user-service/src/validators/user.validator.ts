import { z } from 'zod';

export const registerSchema = z
  .object({
    email: z
      .string({ required_error: 'Email is required' })
      .email('Invalid email format')
      .max(255, 'Email must be less than 255 characters')
      .transform((val) => val.toLowerCase().trim()),
    password: z
      .string({ required_error: 'Password is required' })
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be less than 128 characters')
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
        'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character',
      ),
    username: z
      .string({ required_error: 'Username is required' })
      .min(3, 'Username must be at least 3 characters')
      .max(50, 'Username must be less than 50 characters')
      .regex(
        /^[a-zA-Z0-9_-]+$/,
        'Username can only contain letters, numbers, underscores, and hyphens',
      )
      .transform((val) => val.trim()),
    firstName: z
      .string()
      .min(1, 'First name must not be empty')
      .max(100, 'First name must be less than 100 characters')
      .trim()
      .optional()
      .nullable(),
    lastName: z
      .string()
      .min(1, 'Last name must not be empty')
      .max(100, 'Last name must be less than 100 characters')
      .trim()
      .optional()
      .nullable(),
    bio: z.string().max(1000, 'Bio must be less than 1000 characters').optional().nullable(),
    avatarUrl: z.string().url('Invalid avatar URL').max(500).optional().nullable(),
    avatar: z.string().url('Invalid avatar URL').max(500).optional().nullable(),
    interests: z.array(z.string().max(50)).max(20, 'Maximum 20 interests allowed').optional(),
  })
  .transform((data) => ({
    ...data,
    avatarUrl: data.avatarUrl ?? data.avatar ?? null,
  }));

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .email('Invalid email format')
    .transform((val) => val.toLowerCase().trim()),
  password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required'),
});

export const updateProfileSchema = z
  .object({
    username: z
      .string()
      .min(3, 'Username must be at least 3 characters')
      .max(50, 'Username must be less than 50 characters')
      .regex(
        /^[a-zA-Z0-9_-]+$/,
        'Username can only contain letters, numbers, underscores, and hyphens',
      )
      .transform((val) => val.trim())
      .optional(),
    firstName: z.string().min(1).max(100).trim().optional().nullable(),
    lastName: z.string().min(1).max(100).trim().optional().nullable(),
    bio: z.string().max(1000).optional().nullable(),
    avatarUrl: z.string().url('Invalid avatar URL').max(500).optional().nullable(),
    avatar: z.string().url('Invalid avatar URL').max(500).optional().nullable(),
    interests: z.array(z.string().max(50)).max(20).optional(),
  })
  .transform((data) => {
    const result = { ...data };
    if (result.avatarUrl === undefined && result.avatar !== undefined) {
      result.avatarUrl = result.avatar;
    }
    delete result.avatar;
    return result;
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
