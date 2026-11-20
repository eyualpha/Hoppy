import { NextFunction, Request, Response } from 'express';

import { EventStatus } from '../generated/prisma';
import { EventService } from '../services/event.service';
import {
  cancelEventSchema,
  createEventSchema,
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
}
