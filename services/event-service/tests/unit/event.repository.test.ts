import { PrismaClient } from '../../src/generated/prisma';
import { EventRepository } from '../../src/repositories/event.repository';

interface MockTx {
  event: {
    findUnique: jest.Mock;
    update: jest.Mock;
  };
  processedReviewEvent: {
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    create: jest.Mock;
  };
}

describe('EventRepository — Review Synchronization & Snapshot Ordering', () => {
  let repository: EventRepository;
  let mockPrisma: PrismaClient;
  let mockTx: MockTx;

  const eventId = '123e4567-e89b-12d3-a456-426614174001';
  const targetId = '123e4567-e89b-12d3-a456-426614174000';

  beforeEach(() => {
    mockTx = {
      event: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      processedReviewEvent: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    };

    mockPrisma = {
      $transaction: jest.fn((callback) => callback(mockTx)),
    } as unknown as PrismaClient;

    repository = new EventRepository(mockPrisma);
  });

  it('updates averageRating and records processedReviewEvent when valid and latest', async () => {
    mockTx.processedReviewEvent.findUnique.mockResolvedValue(null);
    mockTx.event.findUnique.mockResolvedValue({ id: targetId, averageRating: 0 });
    mockTx.processedReviewEvent.findFirst.mockResolvedValue(null);
    mockTx.event.update.mockResolvedValue({ id: targetId, averageRating: 4.5 });

    const result = await repository.applyReviewAggregate({
      eventId,
      targetId,
      rating: 5,
      aggregateAvg: 4.5,
      eventTimestamp: new Date('2026-11-23T10:00:00Z'),
    });

    expect(result.updated).toBe(true);
    expect(mockTx.event.update).toHaveBeenCalledWith({
      where: { id: targetId },
      data: { averageRating: 4.5 },
    });
    expect(mockTx.processedReviewEvent.create).toHaveBeenCalledWith({
      data: {
        eventId,
        targetId,
        rating: 5,
        aggregateAvg: 4.5,
        eventTimestamp: expect.any(Date),
      },
    });
  });

  it('prevents double-processing when eventId has already been recorded', async () => {
    mockTx.processedReviewEvent.findUnique.mockResolvedValue({
      eventId,
      targetId,
    });
    mockTx.event.findUnique.mockResolvedValue({ id: targetId, averageRating: 4.5 });

    const result = await repository.applyReviewAggregate({
      eventId,
      targetId,
      rating: 5,
      aggregateAvg: 4.5,
      eventTimestamp: new Date('2026-11-23T10:00:00Z'),
    });

    expect(result.updated).toBe(false);
    expect(result.reason).toBe('DUPLICATE_EVENT');
    expect(mockTx.event.update).not.toHaveBeenCalled();
  });

  it('preserves latest snapshot when an older out-of-order review arrives', async () => {
    mockTx.processedReviewEvent.findUnique.mockResolvedValue(null);
    mockTx.event.findUnique.mockResolvedValue({ id: targetId, averageRating: 4.8 });
    // A newer event already exists with higher timestamp
    mockTx.processedReviewEvent.findFirst.mockResolvedValue({
      eventId: 'newer-event-id',
      eventTimestamp: new Date('2026-11-23T10:10:00Z'),
      aggregateAvg: 4.8,
    });

    const result = await repository.applyReviewAggregate({
      eventId,
      targetId,
      rating: 3,
      aggregateAvg: 4.0, // Stale snapshot
      eventTimestamp: new Date('2026-11-23T10:05:00Z'),
    });

    expect(result.updated).toBe(false);
    expect(result.reason).toBe('STALE_SNAPSHOT');
    expect(mockTx.event.update).not.toHaveBeenCalled();
    // But processedReviewEvent is still recorded so this duplicate won't re-trigger
    expect(mockTx.processedReviewEvent.create).toHaveBeenCalled();
  });

  it('returns TARGET_NOT_FOUND when event does not exist in the database', async () => {
    mockTx.processedReviewEvent.findUnique.mockResolvedValue(null);
    mockTx.event.findUnique.mockResolvedValue(null);

    const result = await repository.applyReviewAggregate({
      eventId,
      targetId,
      rating: 4,
      aggregateAvg: 4.0,
      eventTimestamp: new Date(),
    });

    expect(result.updated).toBe(false);
    expect(result.reason).toBe('TARGET_NOT_FOUND');
    expect(mockTx.event.update).not.toHaveBeenCalled();
  });
});
