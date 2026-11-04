import bcrypt from 'bcrypt';

import { publishUserEvent } from '../../src/events/user.events';
import { UserRepository } from '../../src/repositories/user.repository';
import { AppError, BCRYPT_SALT_ROUNDS, UserService } from '../../src/services/user.service';
import { RegisterInput } from '../../src/validators/user.validator';

jest.mock('../../src/events/user.events', () => ({
  publishUserEvent: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../src/config/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

describe('UserService', () => {
  let userService: UserService;
  let mockUserRepository: jest.Mocked<UserRepository>;

  const mockDbUser = {
    id: 'user-uuid-1234',
    email: 'alice@example.com',
    username: 'alice',
    passwordHash: '$2b$12$someHashedPasswordStringHere',
    firstName: 'Alice',
    lastName: 'Smith',
    bio: 'Software engineer',
    avatarUrl: 'https://example.com/alice.jpg',
    interests: ['coding', 'music'],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    mockUserRepository = {
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findByUsername: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    } as unknown as jest.Mocked<UserRepository>;

    userService = new UserService(mockUserRepository);
  });

  describe('Work Factor / Salt Rounds Requirement', () => {
    it('should use bcrypt work factor of 12 (exceeding SRS minimum of 10)', () => {
      expect(BCRYPT_SALT_ROUNDS).toBe(12);
      expect(BCRYPT_SALT_ROUNDS).toBeGreaterThanOrEqual(10);
    });
  });

  describe('register', () => {
    const validRegisterInput: RegisterInput = {
      email: 'alice@example.com',
      username: 'alice',
      password: 'StrongPassword123!',
      firstName: 'Alice',
      lastName: 'Smith',
      bio: 'Software engineer',
      avatarUrl: 'https://example.com/alice.jpg',
      interests: ['coding', 'music'],
    };

    it('should register a new user, hash password with cost 12, emit event, and return tokens with safe user', async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);
      mockUserRepository.findByUsername.mockResolvedValue(null);
      mockUserRepository.create.mockResolvedValue(mockDbUser);

      const hashSpy = jest
        .spyOn(bcrypt, 'hash')
        .mockImplementation(async () => 'hashed_password_12');

      const result = await userService.register(validRegisterInput);

      expect(mockUserRepository.findByEmail).toHaveBeenCalledWith('alice@example.com');
      expect(mockUserRepository.findByUsername).toHaveBeenCalledWith('alice');
      expect(hashSpy).toHaveBeenCalledWith('StrongPassword123!', 12);
      expect(mockUserRepository.create).toHaveBeenCalledWith({
        email: validRegisterInput.email,
        username: validRegisterInput.username,
        passwordHash: 'hashed_password_12',
        firstName: validRegisterInput.firstName,
        lastName: validRegisterInput.lastName,
        bio: validRegisterInput.bio,
        avatarUrl: validRegisterInput.avatarUrl,
        interests: validRegisterInput.interests,
      });

      // Emits user.registered domain event
      expect(publishUserEvent).toHaveBeenCalledWith('user.registered', {
        userId: mockDbUser.id,
        email: mockDbUser.email,
        username: mockDbUser.username,
        interests: mockDbUser.interests,
      });

      // Returns safe user without password or passwordHash
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.user).not.toHaveProperty('password');
      expect(result.user.id).toBe(mockDbUser.id);
      expect(result.user.email).toBe(mockDbUser.email);
      expect(result.user.username).toBe(mockDbUser.username);

      // Returns both tokens
      expect(typeof result.accessToken).toBe('string');
      expect(typeof result.refreshToken).toBe('string');

      hashSpy.mockRestore();
    });

    it('should throw 409 Conflict if email is already registered', async () => {
      mockUserRepository.findByEmail.mockResolvedValue(mockDbUser);

      await expect(userService.register(validRegisterInput)).rejects.toThrow(
        new AppError('Email already registered', 409),
      );
      expect(mockUserRepository.create).not.toHaveBeenCalled();
    });

    it('should throw 409 Conflict if username is already taken', async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);
      mockUserRepository.findByUsername.mockResolvedValue(mockDbUser);

      await expect(userService.register(validRegisterInput)).rejects.toThrow(
        new AppError('Username already taken', 409),
      );
      expect(mockUserRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    const validLoginInput = {
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    };

    it('should authenticate user with valid credentials and return tokens with safe user', async () => {
      mockUserRepository.findByEmail.mockResolvedValue(mockDbUser);
      const compareSpy = jest.spyOn(bcrypt, 'compare').mockImplementation(async () => true);

      const result = await userService.login(validLoginInput);

      expect(mockUserRepository.findByEmail).toHaveBeenCalledWith('alice@example.com');
      expect(compareSpy).toHaveBeenCalledWith('StrongPassword123!', mockDbUser.passwordHash);

      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.user).not.toHaveProperty('password');
      expect(result.user.id).toBe(mockDbUser.id);
      expect(typeof result.accessToken).toBe('string');
      expect(typeof result.refreshToken).toBe('string');

      compareSpy.mockRestore();
    });

    it('should return identical 401 error when email does not exist', async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);

      await expect(userService.login(validLoginInput)).rejects.toThrow(
        new AppError('Invalid email or password', 401),
      );
    });

    it('should return identical 401 error when password is incorrect', async () => {
      mockUserRepository.findByEmail.mockResolvedValue(mockDbUser);
      const compareSpy = jest.spyOn(bcrypt, 'compare').mockImplementation(async () => false);

      await expect(userService.login(validLoginInput)).rejects.toThrow(
        new AppError('Invalid email or password', 401),
      );

      compareSpy.mockRestore();
    });
  });

  describe('getProfile and updateProfile', () => {
    it('should retrieve safe profile for existing user', async () => {
      mockUserRepository.findById.mockResolvedValue(mockDbUser);

      const user = await userService.getProfile(mockDbUser.id);

      expect(user).not.toHaveProperty('passwordHash');
      expect(user.id).toBe(mockDbUser.id);
    });

    it('should throw 404 when user is not found', async () => {
      mockUserRepository.findById.mockResolvedValue(null);

      await expect(userService.getProfile('non-existent')).rejects.toThrow(
        new AppError('User not found', 404),
      );
    });

    it('should successfully update profile fields, emit user.updated event, and return safe user', async () => {
      mockUserRepository.findById.mockResolvedValue(mockDbUser);
      const updatedUser = {
        ...mockDbUser,
        bio: 'Updated bio text',
        interests: ['hiking', 'cycling'],
      };
      mockUserRepository.update.mockResolvedValue(updatedUser);

      const result = await userService.updateProfile(mockDbUser.id, {
        bio: 'Updated bio text',
        interests: ['hiking', 'cycling'],
      });

      expect(mockUserRepository.findById).toHaveBeenCalledWith(mockDbUser.id);
      expect(mockUserRepository.update).toHaveBeenCalledWith(mockDbUser.id, {
        bio: 'Updated bio text',
        interests: ['hiking', 'cycling'],
      });
      expect(publishUserEvent).toHaveBeenCalledWith('user.updated', {
        userId: updatedUser.id,
        email: updatedUser.email,
        username: updatedUser.username,
        interests: updatedUser.interests,
      });
      expect(result).not.toHaveProperty('passwordHash');
      expect(result.bio).toBe('Updated bio text');
    });

    it('should accept unchanged own username without throwing conflict', async () => {
      mockUserRepository.findById.mockResolvedValue(mockDbUser);
      mockUserRepository.update.mockResolvedValue(mockDbUser);

      const result = await userService.updateProfile(mockDbUser.id, {
        username: mockDbUser.username,
      });

      // findByUsername check was bypassed because username === existingUser.username
      expect(mockUserRepository.findByUsername).not.toHaveBeenCalled();
      expect(mockUserRepository.update).toHaveBeenCalled();
      expect(result.username).toBe(mockDbUser.username);
    });

    it('should update profile and reject duplicate username update from another user with 409', async () => {
      mockUserRepository.findById.mockResolvedValue(mockDbUser);
      mockUserRepository.findByUsername.mockResolvedValue({
        ...mockDbUser,
        id: 'other-user-uuid',
      });

      await expect(
        userService.updateProfile(mockDbUser.id, { username: 'taken_username' }),
      ).rejects.toThrow(new AppError('Username already taken', 409));
    });

    it('should throw 404 if user to update does not exist', async () => {
      mockUserRepository.findById.mockResolvedValue(null);

      await expect(
        userService.updateProfile('non-existent-user-id', { bio: 'Hello' }),
      ).rejects.toThrow(new AppError('User not found', 404));
      expect(mockUserRepository.update).not.toHaveBeenCalled();
    });
  });
});
