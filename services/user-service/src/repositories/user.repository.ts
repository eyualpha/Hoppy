import { Prisma, PrismaClient, User } from '@prisma/client';

import { createDomainEvent, DomainEvents, type DomainEvent } from '@hoppy/shared';
import { prisma as defaultPrisma } from '../config/database';

export interface CreateUserData {
  email: string;
  username: string;
  passwordHash: string;
  firstName?: string | null;
  lastName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  interests?: string[];
}

export interface UpdateUserData {
  email?: string;
  username?: string;
  passwordHash?: string;
  firstName?: string | null;
  lastName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  interests?: string[];
}

export class UserRepository {
  private prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? defaultPrisma;
  }

  /**
   * Look up a user by their unique primary key UUID.
   *
   * @param id - The UUID of the user.
   * @returns The User record or null if not found.
   */
  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  /**
   * Look up a user by their unique email address.
   * Automatically normalizes the query string to lowercase and trimmed.
   *
   * @param email - The email address to look up.
   * @returns The User record or null if not found.
   */
  async findByEmail(email: string): Promise<User | null> {
    const normalizedEmail = email.toLowerCase().trim();
    return this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
  }

  /**
   * Look up a user by their unique username.
   * Automatically trims the query string.
   *
   * @param username - The username to look up.
   * @returns The User record or null if not found.
   */
  async findByUsername(username: string): Promise<User | null> {
    const normalizedUsername = username.trim();
    return this.prisma.user.findUnique({
      where: { username: normalizedUsername },
    });
  }

  /**
   * Persists a new User record with UUID identity, normalized credentials,
   * bcrypt password hash, and optional profile metadata.
   *
   * @param data - The user creation attributes including the pre-hashed password.
   * @returns The created User record.
   */
  async create(data: CreateUserData): Promise<User> {
    return this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          email: data.email.toLowerCase().trim(),
          username: data.username.trim(),
          passwordHash: data.passwordHash,
          firstName: data.firstName ?? null,
          lastName: data.lastName ?? null,
          bio: data.bio ?? null,
          avatarUrl: data.avatarUrl ?? null,
          interests: data.interests ?? [],
        },
      });

      const event = createDomainEvent(DomainEvents.USER_REGISTERED, {
        userId: user.id,
        email: user.email,
        username: user.username,
        interests: user.interests,
      });
      await this.createOutboxEvent(transaction, event);
      return user;
    });
  }

  /**
   * Updates an existing user's profile metadata and settings.
   *
   * @param id - The UUID of the user to update.
   * @param data - The update payload.
   * @returns The updated User record.
   */
  async update(id: string, data: UpdateUserData): Promise<User> {
    return this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.update({
        where: { id },
        data: {
          ...(data.email && { email: data.email.toLowerCase().trim() }),
          ...(data.username && { username: data.username.trim() }),
          ...(data.passwordHash && { passwordHash: data.passwordHash }),
          ...(data.firstName !== undefined && { firstName: data.firstName }),
          ...(data.lastName !== undefined && { lastName: data.lastName }),
          ...(data.bio !== undefined && { bio: data.bio }),
          ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
          ...(data.interests !== undefined && { interests: data.interests }),
        },
      });

      const event = createDomainEvent(DomainEvents.USER_UPDATED, {
        userId: user.id,
        email: user.email,
        username: user.username,
        interests: user.interests,
      });
      await this.createOutboxEvent(transaction, event);
      return user;
    });
  }

  async findPendingOutboxEvents(limit: number): Promise<
    Array<{
      eventId: string;
      eventType: string;
      payload: Prisma.JsonValue;
    }>
  > {
    return this.prisma.outboxEvent.findMany({
      where: { publishedAt: null },
      orderBy: { createdAt: 'asc' },
      take: limit,
      select: { eventId: true, eventType: true, payload: true },
    });
  }

  async markOutboxEventPublished(eventId: string, publishedAt: Date): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { eventId },
      data: { publishedAt },
    });
  }

  private async createOutboxEvent(
    transaction: Prisma.TransactionClient,
    event: DomainEvent,
  ): Promise<void> {
    await transaction.outboxEvent.create({
      data: {
        eventId: event.eventId,
        eventType: event.eventType,
        payload: JSON.parse(JSON.stringify(event)) as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * Deletes a user record by ID.
   *
   * NOTE: This repository method is provided strictly for administrative routines,
   * automated test cleanup, and GDPR 'Right to be Forgotten' workflows.
   * It is intentionally NOT exposed through public HTTP endpoints in UserController.
   *
   * @param id - The UUID of the user to delete.
   * @returns The deleted User record.
   */
  async delete(id: string): Promise<User> {
    return this.prisma.user.delete({
      where: { id },
    });
  }
}
