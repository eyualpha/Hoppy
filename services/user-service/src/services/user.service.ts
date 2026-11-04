import bcrypt from 'bcrypt';

import { logger } from '../config/logger';
import { publishUserEvent } from '../events/user.events';
import { AuthResponse, SafeUser, User } from '../models/user.model';
import { UserRepository } from '../repositories/user.repository';
import { generateAccessToken, generateRefreshToken } from '../utils/jwt.utils';
import { LoginInput, RegisterInput, UpdateProfileInput } from '../validators/user.validator';

export const BCRYPT_SALT_ROUNDS = 12;

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode: number, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export class UserService {
  private userRepository: UserRepository;

  constructor(userRepository?: UserRepository) {
    this.userRepository = userRepository ?? new UserRepository();
  }

  async register(input: RegisterInput): Promise<AuthResponse> {
    const existingEmail = await this.userRepository.findByEmail(input.email);
    if (existingEmail) {
      throw new AppError('Email already registered', 409);
    }

    const existingUsername = await this.userRepository.findByUsername(input.username);
    if (existingUsername) {
      throw new AppError('Username already taken', 409);
    }

    const hashedPassword = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

    const user = await this.userRepository.create({
      email: input.email,
      username: input.username,
      passwordHash: hashedPassword,
      firstName: input.firstName,
      lastName: input.lastName,
      bio: input.bio,
      avatarUrl: input.avatarUrl,
      interests: input.interests,
    });

    logger.info(`User registered: ${user.id} (${user.email})`);

    const tokenPayload = { userId: user.id, email: user.email };
    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    // Publish domain event asynchronously
    publishUserEvent('user.registered', {
      userId: user.id,
      email: user.email,
      username: user.username,
      interests: user.interests,
    }).catch((err) => {
      logger.warn('Failed to publish user.registered event', { error: err.message });
    });

    return {
      user: this.stripPassword(user),
      accessToken,
      refreshToken,
    };
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.userRepository.findByEmail(input.email);
    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }

    const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new AppError('Invalid email or password', 401);
    }

    logger.info(`User logged in: ${user.id} (${user.email})`);

    const tokenPayload = { userId: user.id, email: user.email };
    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    return {
      user: this.stripPassword(user),
      accessToken,
      refreshToken,
    };
  }

  async getProfile(userId: string): Promise<SafeUser> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404);
    }
    return this.stripPassword(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<SafeUser> {
    const existingUser = await this.userRepository.findById(userId);
    if (!existingUser) {
      throw new AppError('User not found', 404);
    }

    if (input.username && input.username !== existingUser.username) {
      const existing = await this.userRepository.findByUsername(input.username);
      if (existing && existing.id !== userId) {
        throw new AppError('Username already taken', 409);
      }
    }

    const user = await this.userRepository.update(userId, input);
    logger.info(`User profile updated: ${user.id}`);

    // Publish user.updated domain event asynchronously (e.g. for matching service in Phase 3)
    publishUserEvent('user.updated', {
      userId: user.id,
      email: user.email,
      username: user.username,
      interests: user.interests,
    }).catch((err) => {
      logger.warn('Failed to publish user.updated event', { error: err.message });
    });

    return this.stripPassword(user);
  }

  private stripPassword(user: User): SafeUser {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash: _hash, ...safeUser } = user;
    return safeUser;
  }
}
