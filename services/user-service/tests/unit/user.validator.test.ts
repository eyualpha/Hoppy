import {
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../../src/validators/user.validator';

describe('User Validators (Zod)', () => {
  describe('registerSchema', () => {
    const validRegistration = {
      email: 'John.Doe@Example.COM',
      password: 'SecurePassword123!',
      username: 'john_doe',
      firstName: 'John',
      lastName: 'Doe',
      bio: 'Enthusiastic photographer and hiker',
      avatarUrl: 'https://example.com/avatar.jpg',
      interests: ['photography', 'hiking'],
    };

    it('should validate and normalize a valid registration payload', () => {
      const result = registerSchema.safeParse(validRegistration);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.email).toBe('john.doe@example.com'); // Lowercase normalized
        expect(result.data.username).toBe('john_doe');
        expect(result.data.password).toBe('SecurePassword123!');
        expect(result.data.firstName).toBe('John');
        expect(result.data.lastName).toBe('Doe');
        expect(result.data.avatarUrl).toBe('https://example.com/avatar.jpg');
        expect(result.data.interests).toEqual(['photography', 'hiking']);
      }
    });

    it('should support legacy avatar field alias mapped to avatarUrl', () => {
      const payload = {
        ...validRegistration,
        avatar: 'https://example.com/legacy-avatar.png',
        avatarUrl: undefined,
      };

      const result = registerSchema.safeParse(payload);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.avatarUrl).toBe('https://example.com/legacy-avatar.png');
      }
    });

    it('should allow optional firstName, lastName, bio, avatar, and interests to be omitted', () => {
      const minimalPayload = {
        email: 'minimal@example.com',
        password: 'Password123$',
        username: 'minimal_user',
      };

      const result = registerSchema.safeParse(minimalPayload);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.email).toBe('minimal@example.com');
        expect(result.data.firstName).toBeUndefined();
        expect(result.data.lastName).toBeUndefined();
        expect(result.data.bio).toBeUndefined();
        expect(result.data.avatarUrl).toBeNull();
      }
    });

    describe('email validation', () => {
      it('should fail if email is missing', () => {
        const payload = { ...validRegistration, email: undefined };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if email format is invalid', () => {
        const payload = { ...validRegistration, email: 'not-an-email' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if email exceeds 255 characters', () => {
        const longEmail = 'a'.repeat(250) + '@test.com';
        const payload = { ...validRegistration, email: longEmail };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });
    });

    describe('password validation', () => {
      it('should fail if password has less than 8 characters', () => {
        const payload = { ...validRegistration, password: 'Pass1!' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if password exceeds 128 characters', () => {
        const payload = { ...validRegistration, password: 'P1!' + 'a'.repeat(130) };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if password lacks an uppercase letter', () => {
        const payload = { ...validRegistration, password: 'password123!' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if password lacks a lowercase letter', () => {
        const payload = { ...validRegistration, password: 'PASSWORD123!' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if password lacks a number', () => {
        const payload = { ...validRegistration, password: 'Password!@#' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if password lacks a special character', () => {
        const payload = { ...validRegistration, password: 'Password123' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });
    });

    describe('username validation', () => {
      it('should fail if username is less than 3 characters', () => {
        const payload = { ...validRegistration, username: 'ab' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if username exceeds 50 characters', () => {
        const payload = { ...validRegistration, username: 'a'.repeat(51) };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if username contains disallowed characters', () => {
        const payload = { ...validRegistration, username: 'user name!' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should accept valid username characters (letters, numbers, underscore, hyphen)', () => {
        const payload = { ...validRegistration, username: 'valid-user_01' };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(true);
      });
    });

    describe('interests validation', () => {
      it('should fail if interests array contains more than 20 items', () => {
        const payload = {
          ...validRegistration,
          interests: Array.from({ length: 21 }, (_, i) => `interest-${i}`),
        };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });

      it('should fail if any interest item exceeds 50 characters', () => {
        const payload = {
          ...validRegistration,
          interests: ['valid', 'a'.repeat(51)],
        };
        const result = registerSchema.safeParse(payload);
        expect(result.success).toBe(false);
      });
    });
  });

  describe('loginSchema', () => {
    it('should validate and normalize valid login payload', () => {
      const payload = {
        email: '  USER@EXAMPLE.COM ',
        password: 'Password123!',
      };

      const result = loginSchema.safeParse(payload);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.email).toBe('user@example.com');
        expect(result.data.password).toBe('Password123!');
      }
    });

    it('should fail if email is invalid format', () => {
      const payload = {
        email: 'invalid-email',
        password: 'Password123!',
      };

      const result = loginSchema.safeParse(payload);
      expect(result.success).toBe(false);
    });

    it('should fail if password is empty', () => {
      const payload = {
        email: 'user@example.com',
        password: '',
      };

      const result = loginSchema.safeParse(payload);
      expect(result.success).toBe(false);
    });
  });

  describe('updateProfileSchema', () => {
    it('should validate partial profile update fields', () => {
      const payload = {
        bio: 'Updated bio',
        interests: ['gardening'],
      };

      const result = updateProfileSchema.safeParse(payload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.bio).toBe('Updated bio');
        expect(result.data.interests).toEqual(['gardening']);
      }
    });
  });
});
