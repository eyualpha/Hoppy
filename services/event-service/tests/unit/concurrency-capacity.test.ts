import { EventStatus, Prisma, PrismaClient, RsvpStatus } from '../../src/generated/prisma';
import { EventRepository } from '../../src/repositories/event.repository';
import { AppError } from '../../src/services/app-error';

describe('Concurrent RSVP Capacity & Atomicity Test Suite', () => {
  interface SimulatedEvent {
    id: string;
    title: string;
    maxAttendees: number;
    currentAttendees: number;
    status: EventStatus;
  }

  interface SimulatedRsvp {
    id: string;
    eventId: string;
    userId: string;
    status: RsvpStatus;
    createdAt: Date;
  }

  class MockTransactionalDatabase {
    events = new Map<string, SimulatedEvent>();
    rsvps = new Map<string, SimulatedRsvp>(); // key: `${eventId}:${userId}`
    outbox = new Map<string, unknown>();

    // Mutex lock to emulate PostgreSQL row-level 'SELECT ... FOR UPDATE' inside transactions
    private eventLocks = new Map<string, Promise<void>>();

    async acquireLock(eventId: string): Promise<() => void> {
      while (this.eventLocks.has(eventId)) {
        await this.eventLocks.get(eventId);
      }

      let releaseLock!: () => void;
      const lockPromise = new Promise<void>((resolve) => {
        releaseLock = () => {
          this.eventLocks.delete(eventId);
          resolve();
        };
      });

      this.eventLocks.set(eventId, lockPromise);
      return releaseLock;
    }

    createPrismaMock(): PrismaClient {
      const executeTransaction = async <T>(
        callback: (tx: Prisma.TransactionClient) => Promise<T>,
      ): Promise<T> => {
        const tx = {
          $queryRaw: async (_queryParts: TemplateStringsArray, ...args: unknown[]) => {
            const eventId = String(args[0] ?? '');
            const event = this.events.get(eventId);
            if (!event) return [];
            return [
              {
                id: event.id,
                maxAttendees: event.maxAttendees,
                currentAttendees: event.currentAttendees,
                status: event.status,
              },
            ];
          },
          event: {
            findUnique: async ({ where }: { where: { id: string } }) => {
              const ev = this.events.get(where.id);
              return ev ? { ...ev } : null;
            },
            update: async ({
              where,
              data,
            }: {
              where: { id: string };
              data: {
                currentAttendees?: { increment?: number; decrement?: number };
              };
            }) => {
              const ev = this.events.get(where.id);
              if (!ev) throw new Error('Event not found');
              if (data.currentAttendees?.increment) {
                ev.currentAttendees += data.currentAttendees.increment;
              }
              if (data.currentAttendees?.decrement) {
                ev.currentAttendees -= data.currentAttendees.decrement;
              }
              return { ...ev };
            },
          },
          rsvp: {
            findUnique: async ({
              where,
            }: {
              where: { eventId_userId: { eventId: string; userId: string } };
            }) => {
              const key = `${where.eventId_userId.eventId}:${where.eventId_userId.userId}`;
              const r = this.rsvps.get(key);
              return r ? { ...r } : null;
            },
            create: async ({
              data,
            }: {
              data: { eventId: string; userId: string; status: RsvpStatus };
            }) => {
              const key = `${data.eventId}:${data.userId}`;
              const r: SimulatedRsvp = {
                id: `rsvp-${Math.random()}`,
                eventId: data.eventId,
                userId: data.userId,
                status: data.status,
                createdAt: new Date(),
              };
              this.rsvps.set(key, r);
              return { ...r };
            },
            update: async ({
              where,
              data,
            }: {
              where: { id: string };
              data: { status: RsvpStatus };
            }) => {
              for (const [key, r] of this.rsvps.entries()) {
                if (r.id === where.id) {
                  r.status = data.status;
                  this.rsvps.set(key, r);
                  return { ...r };
                }
              }
              throw new Error('RSVP not found');
            },
            delete: async ({ where }: { where: { id: string } }) => {
              for (const [key, r] of this.rsvps.entries()) {
                if (r.id === where.id) {
                  this.rsvps.delete(key);
                  return { ...r };
                }
              }
              throw new Error('RSVP not found');
            },
          },
          outboxEvent: {
            create: async ({ data }: { data: { eventId: string; payload: unknown } }) => {
              this.outbox.set(data.eventId, data);
              return data;
            },
          },
        } as unknown as Prisma.TransactionClient;

        return callback(tx);
      };

      return {
        $transaction: executeTransaction,
      } as unknown as PrismaClient;
    }
  }

  it('guarantees that 50 concurrent GOING requests for an event with maxAttendees=5 never exceed capacity', async () => {
    const db = new MockTransactionalDatabase();
    const eventId = '123e4567-e89b-12d3-a456-426614174000';
    const MAX_ATTENDEES = 5;
    const CONCURRENT_REQUESTS = 50;

    db.events.set(eventId, {
      id: eventId,
      title: 'Popular Workshop',
      maxAttendees: MAX_ATTENDEES,
      currentAttendees: 0,
      status: EventStatus.PUBLISHED,
    });

    const prismaMock = db.createPrismaMock();

    // Wrap the transaction callback to acquire the simulated row lock
    const originalTransaction = prismaMock.$transaction.bind(prismaMock);
    prismaMock.$transaction = (async <T>(
      callback: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> => {
      const release = await db.acquireLock(eventId);
      try {
        return await originalTransaction(callback);
      } finally {
        release();
      }
    }) as typeof prismaMock.$transaction;

    const repository = new EventRepository(prismaMock);

    // Launch 50 concurrent requests simultaneously
    const requests = Array.from({ length: CONCURRENT_REQUESTS }, (_, index) => {
      const userId = `user-${index}`;
      return repository
        .upsertRsvp(eventId, userId, RsvpStatus.GOING)
        .then((res) => ({ success: true as const, res }))
        .catch((err: AppError) => ({
          success: false as const,
          statusCode: err.statusCode,
          code: err.code,
        }));
    });

    const results = await Promise.all(requests);

    const successful = results.filter((r) => r.success);
    const rejected = results.filter((r) => !r.success);

    // Exactly 5 requests must succeed
    expect(successful.length).toBe(MAX_ATTENDEES);

    // Exactly 45 requests must be rejected with 409 Conflict
    expect(rejected.length).toBe(CONCURRENT_REQUESTS - MAX_ATTENDEES);
    for (const rej of rejected) {
      if (!rej.success) {
        expect(rej.statusCode).toBe(409);
        expect(rej.code).toBe('EVENT_FULL');
      }
    }

    // Verify currentAttendees in storage is exactly maxAttendees and never exceeded
    const finalEvent = db.events.get(eventId)!;
    expect(finalEvent.currentAttendees).toBe(MAX_ATTENDEES);

    // Verify exactly 5 GOING rsvp records in storage
    const goingRsvps = Array.from(db.rsvps.values()).filter((r) => r.status === RsvpStatus.GOING);
    expect(goingRsvps.length).toBe(MAX_ATTENDEES);
  });

  it('guarantees idempotency under concurrent duplicate requests from the same user', async () => {
    const db = new MockTransactionalDatabase();
    const eventId = '123e4567-e89b-12d3-a456-426614174000';
    const singleUserId = 'user-same-repeated';

    db.events.set(eventId, {
      id: eventId,
      title: 'Solo Workshop',
      maxAttendees: 1,
      currentAttendees: 0,
      status: EventStatus.PUBLISHED,
    });

    const prismaMock = db.createPrismaMock();
    const originalTransaction = prismaMock.$transaction.bind(prismaMock);
    prismaMock.$transaction = (async <T>(
      callback: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> => {
      const release = await db.acquireLock(eventId);
      try {
        return await originalTransaction(callback);
      } finally {
        release();
      }
    }) as typeof prismaMock.$transaction;

    const repository = new EventRepository(prismaMock);

    // Send 10 identical requests concurrently from the same user
    const duplicateRequests = Array.from({ length: 10 }, () =>
      repository
        .upsertRsvp(eventId, singleUserId, RsvpStatus.GOING)
        .then(() => ({ success: true }))
        .catch((err) => ({ success: false, err })),
    );

    const results = await Promise.all(duplicateRequests);

    // All replayed requests from the same user should succeed without error
    const successful = results.filter((r) => r.success);
    expect(successful.length).toBe(10);

    // And currentAttendees must be exactly 1, not 10
    expect(db.events.get(eventId)!.currentAttendees).toBe(1);
    expect(db.rsvps.size).toBe(1);
  });

  it('frees a capacity slot atomically when an attendee changes to NOT_GOING', async () => {
    const db = new MockTransactionalDatabase();
    const eventId = '123e4567-e89b-12d3-a456-426614174000';
    const userA = 'user-a';
    const userB = 'user-b';

    db.events.set(eventId, {
      id: eventId,
      title: 'One-Seat Event',
      maxAttendees: 1,
      currentAttendees: 1,
      status: EventStatus.PUBLISHED,
    });
    db.rsvps.set(`${eventId}:${userA}`, {
      id: 'rsvp-a',
      eventId,
      userId: userA,
      status: RsvpStatus.GOING,
      createdAt: new Date(),
    });

    const prismaMock = db.createPrismaMock();
    const originalTransaction = prismaMock.$transaction.bind(prismaMock);
    prismaMock.$transaction = (async <T>(
      callback: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> => {
      const release = await db.acquireLock(eventId);
      try {
        return await originalTransaction(callback);
      } finally {
        release();
      }
    }) as typeof prismaMock.$transaction;

    const repository = new EventRepository(prismaMock);

    // Before User A leaves, User B is rejected
    await expect(repository.upsertRsvp(eventId, userB, RsvpStatus.GOING)).rejects.toMatchObject({
      statusCode: 409,
      code: 'EVENT_FULL',
    });

    // User A transitions to NOT_GOING (frees slot)
    const cancelRes = await repository.upsertRsvp(eventId, userA, RsvpStatus.NOT_GOING);
    expect(cancelRes.event.currentAttendees).toBe(0);

    // Now User B successfully claims the freed slot
    const bookRes = await repository.upsertRsvp(eventId, userB, RsvpStatus.GOING);
    expect(bookRes.event.currentAttendees).toBe(1);
    expect(db.events.get(eventId)!.currentAttendees).toBe(1);
  });
});
