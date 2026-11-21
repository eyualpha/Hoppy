import { EventStatus, RsvpStatus } from '../../src/generated/prisma';
import { EventRepository } from '../../src/repositories/event.repository';
import { AppError } from '../../src/services/app-error';
import { EventService } from '../../src/services/event.service';
import { UserClientService } from '../../src/services/user-client.service';

describe('EventService — RSVP, Capacity, and Nearby Discovery', () => {
  let eventService: EventService;
  let mockEventRepository: jest.Mocked<EventRepository>;
  let mockUserClient: jest.Mocked<UserClientService>;

  const baseEvent = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    title: 'Weekend Climbing',
    description: 'Bouldering session',
    hobbyId: 'climbing',
    organizerId: '123e4567-e89b-12d3-a456-426614174001',
    city: 'Seattle',
    address: '123 Pike St',
    latitude: 47.6062,
    longitude: -122.3321,
    startDate: new Date('2026-12-01T10:00:00Z'),
    endDate: new Date('2026-12-01T12:00:00Z'),
    maxAttendees: 2,
    currentAttendees: 0,
    status: EventStatus.PUBLISHED,
    averageRating: 0,
    imageUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockEventRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      list: jest.fn(),
      findNearby: jest.fn(),
      upsertRsvp: jest.fn(),
      deleteRsvp: jest.fn(),
      findRsvpsByEventId: jest.fn(),
      findUserRsvp: jest.fn(),
      update: jest.fn(),
      cancel: jest.fn(),
      findPendingOutboxEvents: jest.fn(),
      markOutboxEventPublished: jest.fn(),
    } as unknown as jest.Mocked<EventRepository>;

    mockUserClient = {
      validateUser: jest.fn().mockResolvedValue({ status: 'valid' }),
    } as unknown as jest.Mocked<UserClientService>;

    eventService = new EventService(mockEventRepository, mockUserClient);
  });

  describe('RSVP Operations and Status Transitions', () => {
    const userId = '123e4567-e89b-12d3-a456-426614174002';
    const eventId = baseEvent.id;

    it('requires authentication for RSVP', async () => {
      await expect(eventService.rsvp(eventId, '', RsvpStatus.GOING)).rejects.toThrow(
        new AppError('Authentication required', 401, 'UNAUTHENTICATED'),
      );
    });

    it('handles initial GOING RSVP: records RSVP and increments count', async () => {
      const mockResult = {
        rsvp: {
          id: 'rsvp-1',
          eventId,
          userId,
          status: RsvpStatus.GOING,
          createdAt: new Date(),
        },
        event: { ...baseEvent, currentAttendees: 1 },
        statusTransition: { from: null, to: RsvpStatus.GOING },
      };
      mockEventRepository.upsertRsvp.mockResolvedValue(mockResult);

      const result = await eventService.rsvp(eventId, userId, RsvpStatus.GOING);

      expect(mockEventRepository.upsertRsvp).toHaveBeenCalledWith(
        eventId,
        userId,
        RsvpStatus.GOING,
      );
      expect(result.rsvp.status).toBe(RsvpStatus.GOING);
      expect(result.event.currentAttendees).toBe(1);
      expect(result.statusTransition.from).toBeNull();
    });

    it('handles duplicate / replayed RSVP idempotently without altering attendees count', async () => {
      const duplicateResult = {
        rsvp: {
          id: 'rsvp-1',
          eventId,
          userId,
          status: RsvpStatus.GOING,
          createdAt: new Date(),
        },
        event: { ...baseEvent, currentAttendees: 1 },
        statusTransition: { from: RsvpStatus.GOING, to: RsvpStatus.GOING },
      };
      mockEventRepository.upsertRsvp.mockResolvedValue(duplicateResult);

      const result = await eventService.rsvp(eventId, userId, RsvpStatus.GOING);

      expect(result.statusTransition.from).toBe(RsvpStatus.GOING);
      expect(result.statusTransition.to).toBe(RsvpStatus.GOING);
      expect(result.event.currentAttendees).toBe(1);
    });

    it('handles status transition from MAYBE to GOING', async () => {
      const transitionResult = {
        rsvp: {
          id: 'rsvp-1',
          eventId,
          userId,
          status: RsvpStatus.GOING,
          createdAt: new Date(),
        },
        event: { ...baseEvent, currentAttendees: 1 },
        statusTransition: { from: RsvpStatus.MAYBE, to: RsvpStatus.GOING },
      };
      mockEventRepository.upsertRsvp.mockResolvedValue(transitionResult);

      const result = await eventService.rsvp(eventId, userId, RsvpStatus.GOING);

      expect(result.statusTransition.from).toBe(RsvpStatus.MAYBE);
      expect(result.statusTransition.to).toBe(RsvpStatus.GOING);
      expect(result.event.currentAttendees).toBe(1);
    });

    it('handles status transition from GOING to NOT_GOING: decrements count', async () => {
      const transitionResult = {
        rsvp: {
          id: 'rsvp-1',
          eventId,
          userId,
          status: RsvpStatus.NOT_GOING,
          createdAt: new Date(),
        },
        event: { ...baseEvent, currentAttendees: 0 },
        statusTransition: { from: RsvpStatus.GOING, to: RsvpStatus.NOT_GOING },
      };
      mockEventRepository.upsertRsvp.mockResolvedValue(transitionResult);

      const result = await eventService.rsvp(eventId, userId, RsvpStatus.NOT_GOING);

      expect(result.statusTransition.from).toBe(RsvpStatus.GOING);
      expect(result.statusTransition.to).toBe(RsvpStatus.NOT_GOING);
      expect(result.event.currentAttendees).toBe(0);
    });

    it('rejects GOING request with 409 Conflict when event is at full capacity', async () => {
      mockEventRepository.upsertRsvp.mockRejectedValue(
        new AppError('Event is at full capacity', 409, 'EVENT_FULL'),
      );

      await expect(eventService.rsvp(eventId, userId, RsvpStatus.GOING)).rejects.toThrow(
        'Event is at full capacity',
      );
      await expect(eventService.rsvp(eventId, userId, RsvpStatus.GOING)).rejects.toMatchObject({
        statusCode: 409,
        code: 'EVENT_FULL',
      });
    });

    it('rejects RSVP on a cancelled event with 409 Conflict', async () => {
      mockEventRepository.upsertRsvp.mockRejectedValue(
        new AppError('Cannot RSVP to a cancelled event', 409, 'EVENT_CANCELLED'),
      );

      await expect(eventService.rsvp(eventId, userId, RsvpStatus.GOING)).rejects.toThrow(
        'Cannot RSVP to a cancelled event',
      );
      await expect(eventService.rsvp(eventId, userId, RsvpStatus.GOING)).rejects.toMatchObject({
        statusCode: 409,
        code: 'EVENT_CANCELLED',
      });
    });

    it('handles RSVP removal: decrements count when removing a GOING RSVP', async () => {
      mockEventRepository.deleteRsvp.mockResolvedValue({
        success: true,
        event: { ...baseEvent, currentAttendees: 0 },
        removedStatus: RsvpStatus.GOING,
      });

      const result = await eventService.deleteRsvp(eventId, userId);

      expect(result.success).toBe(true);
      expect(result.event.currentAttendees).toBe(0);
      expect(result.removedStatus).toBe(RsvpStatus.GOING);
    });

    it('fetches user RSVP status', async () => {
      const mockRsvp = {
        id: 'rsvp-1',
        eventId,
        userId,
        status: RsvpStatus.GOING,
        createdAt: new Date(),
      };
      mockEventRepository.findUserRsvp.mockResolvedValue(mockRsvp);

      const result = await eventService.getUserRsvp(eventId, userId);

      expect(mockEventRepository.findUserRsvp).toHaveBeenCalledWith(eventId, userId);
      expect(result).toEqual(mockRsvp);
    });
  });

  describe('Geospatial Nearby Search', () => {
    it('validates coordinates and delegates to repository with default 25km radius', async () => {
      const mockEvents = [
        {
          ...baseEvent,
          distance: 2.5,
          distance_km: 2.5,
        },
      ];
      mockEventRepository.findNearby.mockResolvedValue(mockEvents);

      const events = await eventService.findNearby(47.6062, -122.3321);

      expect(mockEventRepository.findNearby).toHaveBeenCalledWith(47.6062, -122.3321, 25);
      expect(events).toEqual(mockEvents);
    });

    it('accepts custom radius', async () => {
      mockEventRepository.findNearby.mockResolvedValue([]);

      await eventService.findNearby(47.6062, -122.3321, 50);

      expect(mockEventRepository.findNearby).toHaveBeenCalledWith(47.6062, -122.3321, 50);
    });

    it('rejects invalid latitude, longitude, or non-positive radius', async () => {
      await expect(eventService.findNearby(95, 0)).rejects.toThrow(
        new AppError('Invalid latitude value', 400, 'INVALID_LATITUDE'),
      );

      await expect(eventService.findNearby(0, -190)).rejects.toThrow(
        new AppError('Invalid longitude value', 400, 'INVALID_LONGITUDE'),
      );

      await expect(eventService.findNearby(0, 0, -10)).rejects.toThrow(
        new AppError('Invalid radius value', 400, 'INVALID_RADIUS'),
      );
    });
  });

  describe('Capacity constraints on Event update', () => {
    it('rejects reducing maxAttendees below currentAttendees', async () => {
      mockEventRepository.findById.mockResolvedValue({
        ...baseEvent,
        currentAttendees: 10,
        maxAttendees: 20,
      });

      await expect(
        eventService.update(baseEvent.id, baseEvent.organizerId, { maxAttendees: 5 }),
      ).rejects.toThrow(
        new AppError(
          'maxAttendees cannot be less than current attendees count',
          400,
          'INVALID_MAX_ATTENDEES',
        ),
      );
    });
  });
});
