import { NextFunction, Request, Response } from 'express';

import { EventStatus, RsvpStatus } from '../generated/prisma';
import { EventService } from '../services/event.service';
import {
  cancelEventSchema,
  createEventSchema,
  nearbyQuerySchema,
  rsvpSchema,
  updateEventSchema,
} from '../validators/event.validator';

export class EventController {
  constructor(private readonly eventService = new EventService()) {}

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = createEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }
      const event = await this.eventService.create(req.user!.userId, parsed.data);
      res
        .status(201)
        .json({ success: true, message: 'Event created successfully', data: { event } });
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.query.latitude !== undefined || req.query.lat !== undefined) {
        await this.nearby(req, res, next);
        return;
      }

      const requestedStatus = req.query.status as string | undefined;
      if (requestedStatus && !Object.values(EventStatus).includes(requestedStatus as EventStatus)) {
        res.status(400).json({
          success: false,
          message: 'Invalid event status',
        });
        return;
      }
      const events = await this.eventService.list({
        hobbyId: req.query.hobbyId as string | undefined,
        city: req.query.city as string | undefined,
        status: requestedStatus as EventStatus | undefined,
      });
      res.status(200).json({ success: true, data: { events } });
    } catch (error) {
      next(error);
    }
  }

  async nearby(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = nearbyQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const { latitude, longitude, radiusKm } = parsed.data;
      const events = await this.eventService.findNearby(latitude, longitude, radiusKm);
      res.status(200).json({ success: true, data: { events } });
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const event = await this.eventService.getById(req.params.id);
      res.status(200).json({ success: true, data: { event } });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = updateEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }
      const event = await this.eventService.update(req.params.id, req.user!.userId, parsed.data);
      res
        .status(200)
        .json({ success: true, message: 'Event updated successfully', data: { event } });
    } catch (error) {
      next(error);
    }
  }

  async cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = cancelEventSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }
      const event = await this.eventService.cancel(
        req.params.id,
        req.user!.userId,
        parsed.data.reason,
      );
      res
        .status(200)
        .json({ success: true, message: 'Event cancelled successfully', data: { event } });
    } catch (error) {
      next(error);
    }
  }

  async createRsvp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = rsvpSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await this.eventService.rsvp(
        req.params.id,
        req.user!.userId,
        parsed.data.status,
      );

      res.status(200).json({
        success: true,
        message: 'RSVP recorded successfully',
        data: {
          rsvp: result.rsvp,
          event: result.event,
          statusTransition: result.statusTransition,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteRsvp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.eventService.deleteRsvp(req.params.id, req.user!.userId);
      res.status(200).json({
        success: true,
        message: 'RSVP removed successfully',
        data: {
          event: result.event,
          removedStatus: result.removedStatus,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async listRsvps(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestedStatus = req.query.status as string | undefined;
      if (requestedStatus && !Object.values(RsvpStatus).includes(requestedStatus as RsvpStatus)) {
        res.status(400).json({
          success: false,
          message: 'Invalid RSVP status filter',
        });
        return;
      }

      const rsvps = await this.eventService.getRsvps(
        req.params.id,
        requestedStatus as RsvpStatus | undefined,
      );
      res.status(200).json({ success: true, data: { rsvps } });
    } catch (error) {
      next(error);
    }
  }

  async getUserRsvp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rsvp = await this.eventService.getUserRsvp(req.params.id, req.user!.userId);
      res.status(200).json({
        success: true,
        data: {
          rsvp,
          hasRsvp: rsvp !== null,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}
