import { Request, Response } from 'express';

import { EventController } from '../../src/controllers/event.controller';
import { Event, EventStatus, Rsvp, RsvpStatus } from '../../src/generated/prisma';
import { EventService } from '../../src/services/event.service';

describe('EventController Unit Tests', () => {
  let controller: EventController;
  let mockEventService: jest.Mocked<EventService>;
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: jest.Mock;

  beforeEach(() => {
    mockEventService = {
      create: jest.fn(),
      list: jest.fn(),
      findNearby: jest.fn(),
      getById: jest.fn(),
      update: jest.fn(),
      cancel: jest.fn(),
      rsvp: jest.fn(),
      deleteRsvp: jest.fn(),
      getRsvps: jest.fn(),
      getUserRsvp: jest.fn(),
    } as unknown as jest.Mocked<EventService>;

    controller = new EventController(mockEventService);

    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
  });

  describe('create', () => {
    it('returns 400 when validation fails', async () => {
      mockReq = { body: {} };
      await controller.create(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('returns 201 on valid creation', async () => {
      mockReq = {
        user: { userId: '123e4567-e89b-12d3-a456-426614174000', email: 'test@example.com' },
        body: {
          title: 'Board Games Night',
          description: 'Fun board games',
          hobbyId: 'board-games',
          city: 'Austin',
          address: '123 Main St',
          latitude: 30.2672,
          longitude: -97.7431,
          startDate: new Date(Date.now() + 86400000).toISOString(),
          maxAttendees: 20,
        },
      };
      const mockEvent = { id: 'event-1', title: 'Board Games Night' };
      mockEventService.create.mockResolvedValue(mockEvent as unknown as Event);

      await controller.create(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(201);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, data: { event: mockEvent } }),
      );
    });
  });

  describe('list', () => {
    it('returns 400 for invalid status', async () => {
      mockReq = { query: { status: 'INVALID_STATUS' } };
      await controller.list(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('returns 200 with list of events', async () => {
      mockReq = { query: { status: 'PUBLISHED' } };
      mockEventService.list.mockResolvedValue([{ id: '1' }] as unknown as Event[]);
      await controller.list(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    it('delegates to nearby when coordinates are present', async () => {
      mockReq = { query: { latitude: '30.2672', longitude: '-97.7431', radiusKm: '25' } };
      mockEventService.findNearby.mockResolvedValue([]);
      await controller.list(mockReq as Request, mockRes as Response, mockNext);
      expect(mockEventService.findNearby).toHaveBeenCalled();
    });
  });

  describe('nearby', () => {
    it('returns 400 on validation failure', async () => {
      mockReq = { query: {} };
      await controller.nearby(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('returns 200 on valid coordinates', async () => {
      mockReq = { query: { latitude: '30.2672', longitude: '-97.7431', radiusKm: '25' } };
      mockEventService.findNearby.mockResolvedValue([]);
      await controller.nearby(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });
  });

  describe('get', () => {
    it('returns 200 with event', async () => {
      mockReq = { params: { id: 'event-1' } };
      mockEventService.getById.mockResolvedValue({ id: 'event-1' } as unknown as Event);
      await controller.get(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    it('calls next on error', async () => {
      mockReq = { params: { id: 'event-1' } };
      const err = new Error('Database down');
      mockEventService.getById.mockRejectedValue(err);
      await controller.get(mockReq as Request, mockRes as Response, mockNext);
      expect(mockNext).toHaveBeenCalledWith(err);
    });
  });

  describe('update', () => {
    it('returns 400 on invalid update body', async () => {
      mockReq = { params: { id: 'event-1' }, body: { maxAttendees: -5 } };
      await controller.update(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('returns 200 on successful update', async () => {
      mockReq = {
        params: { id: 'event-1' },
        user: { userId: '123e4567-e89b-12d3-a456-426614174000', email: 'test@example.com' },
        body: { title: 'Updated Title' },
      };
      mockEventService.update.mockResolvedValue({
        id: 'event-1',
        title: 'Updated Title',
      } as unknown as Event);
      await controller.update(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });
  });

  describe('cancel', () => {
    it('returns 400 on invalid cancel body', async () => {
      mockReq = { params: { id: 'event-1' }, body: { reason: 'x'.repeat(1001) } };
      await controller.cancel(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('returns 200 on successful cancellation', async () => {
      mockReq = {
        params: { id: 'event-1' },
        user: { userId: '123e4567-e89b-12d3-a456-426614174000', email: 'test@example.com' },
        body: { reason: 'Severe weather alert' },
      };
      mockEventService.cancel.mockResolvedValue({
        id: 'event-1',
        status: EventStatus.CANCELLED,
      } as unknown as Event);
      await controller.cancel(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });
  });

  describe('RSVP endpoints', () => {
    it('createRsvp returns 400 for invalid rsvp status', async () => {
      mockReq = { params: { id: 'event-1' }, body: { status: 'INVALID' } };
      await controller.createRsvp(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('createRsvp returns 200 on successful RSVP', async () => {
      mockReq = {
        params: { id: 'event-1' },
        user: { userId: 'user-1', email: 'user@example.com' },
        body: { status: RsvpStatus.GOING },
      };
      mockEventService.rsvp.mockResolvedValue({
        rsvp: { id: 'rsvp-1', status: RsvpStatus.GOING } as unknown as Rsvp,
        event: { id: 'event-1' } as unknown as Event,
        statusTransition: { from: null, to: RsvpStatus.GOING },
      });
      await controller.createRsvp(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    it('deleteRsvp returns 200 on deletion', async () => {
      mockReq = {
        params: { id: 'event-1' },
        user: { userId: 'user-1', email: 'user@example.com' },
      };
      mockEventService.deleteRsvp.mockResolvedValue({
        success: true,
        event: { id: 'event-1' } as unknown as Event,
        removedStatus: RsvpStatus.GOING,
      });
      await controller.deleteRsvp(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    it('listRsvps rejects invalid status with 400', async () => {
      mockReq = { params: { id: 'event-1' }, query: { status: 'UNKNOWN' } };
      await controller.listRsvps(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('listRsvps returns 200 with rsvps', async () => {
      mockReq = { params: { id: 'event-1' }, query: { status: 'GOING' } };
      mockEventService.getRsvps.mockResolvedValue([]);
      await controller.listRsvps(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    it('getUserRsvp returns 200 with user rsvp', async () => {
      mockReq = {
        params: { id: 'event-1' },
        user: { userId: 'user-1', email: 'user@example.com' },
      };
      mockEventService.getUserRsvp.mockResolvedValue({ id: 'rsvp-1' } as unknown as Rsvp);
      await controller.getUserRsvp(mockReq as Request, mockRes as Response, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ data: { rsvp: { id: 'rsvp-1' }, hasRsvp: true } }),
      );
    });
  });
});
