import { prisma } from '../../src/config/database';
import { UserRepository } from '../../src/repositories/user.repository';

jest.mock('../../src/config/database', () => {
  const transaction = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    outboxEvent: {
      create: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
  };
  return {
    prisma: {
      ...transaction,
      $transaction: jest.fn((callback) => callback(transaction)),
    },
  };
});

describe('UserRepository', () => {
  let repository: UserRepository;
  const mockUser = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    email: 'test@example.com',
    username: 'testuser',
    passwordHash: 'hashed_secret',
    firstName: 'Test',
    lastName: 'User',
    bio: 'Hello world',
    avatarUrl: 'https://example.com/avatar.png',
    interests: ['hiking', 'photography'],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    repository = new UserRepository();
    (prisma.$transaction as jest.Mock).mockImplementation((callback) => callback(prisma));
  });

  describe('findById', () => {
    it('should find user by id', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      const result = await repository.findById(mockUser.id);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: mockUser.id },
      });
      expect(result).toEqual(mockUser);
    });

    it('should return null if user not found', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await repository.findById('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('findByEmail', () => {
    it('should normalize email to lowercase and trim whitespace before querying', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      const result = await repository.findByEmail('  TEST@Example.COM  ');

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
      expect(result).toEqual(mockUser);
    });
  });

  describe('findByUsername', () => {
    it('should trim username before querying', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      const result = await repository.findByUsername('  testuser  ');

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { username: 'testuser' },
      });
      expect(result).toEqual(mockUser);
    });
  });

  describe('create', () => {
    it('should create user with normalized email and trimmed username', async () => {
      (prisma.user.create as jest.Mock).mockResolvedValue(mockUser);
      (prisma.outboxEvent.create as jest.Mock).mockResolvedValue({});

      const createData = {
        email: '  TEST@Example.COM  ',
        username: '  testuser  ',
        passwordHash: 'hashed_secret',
        firstName: 'Test',
        lastName: 'User',
        bio: 'Hello world',
        avatarUrl: 'https://example.com/avatar.png',
        interests: ['hiking', 'photography'],
      };

      const result = await repository.create(createData);

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          ...createData,
          email: 'test@example.com',
          username: 'testuser',
        },
      });
      expect(prisma.outboxEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: 'user.registered',
          payload: expect.objectContaining({
            eventType: 'user.registered',
            version: 1,
            data: {
              userId: mockUser.id,
              email: mockUser.email,
              username: mockUser.username,
              interests: mockUser.interests,
            },
          }),
        }),
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(result).toEqual(mockUser);
    });
  });

  describe('update', () => {
    it('should update user and normalize email/username if provided', async () => {
      const updatedUser = { ...mockUser, bio: 'Updated bio' };
      (prisma.user.update as jest.Mock).mockResolvedValue(updatedUser);
      (prisma.outboxEvent.create as jest.Mock).mockResolvedValue({});

      const result = await repository.update(mockUser.id, {
        email: '  NEW@Example.COM ',
        username: '  newuser ',
        bio: 'Updated bio',
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          email: 'new@example.com',
          username: 'newuser',
          bio: 'Updated bio',
        },
      });
      expect(prisma.outboxEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: 'user.updated',
          payload: expect.objectContaining({
            eventType: 'user.updated',
            data: {
              userId: updatedUser.id,
              email: updatedUser.email,
              username: updatedUser.username,
              interests: updatedUser.interests,
            },
          }),
        }),
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(result).toEqual(updatedUser);
    });
  });

  describe('outbox', () => {
    it('should return unpublished events in creation order', async () => {
      (prisma.outboxEvent.findMany as jest.Mock).mockResolvedValue([]);

      await repository.findPendingOutboxEvents(25);

      expect(prisma.outboxEvent.findMany).toHaveBeenCalledWith({
        where: { publishedAt: null },
        orderBy: { createdAt: 'asc' },
        take: 25,
        select: { eventId: true, eventType: true, payload: true },
      });
    });

    it('should mark an event published only after successful delivery', async () => {
      const publishedAt = new Date();
      await repository.markOutboxEventPublished('event-id', publishedAt);

      expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
        where: { eventId: 'event-id' },
        data: { publishedAt },
      });
    });
  });

  describe('delete', () => {
    it('should delete user by id for GDPR/administrative cleanup', async () => {
      (prisma.user.delete as jest.Mock).mockResolvedValue(mockUser);

      const result = await repository.delete(mockUser.id);

      expect(prisma.user.delete).toHaveBeenCalledWith({
        where: { id: mockUser.id },
      });
      expect(result).toEqual(mockUser);
    });
  });
});
