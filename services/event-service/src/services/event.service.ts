import { Event, EventStatus, Rsvp, RsvpStatus } from '../generated/prisma';
import {
  EventRepository,
  NearbyEvent,
  RsvpDeleteResult,
  RsvpUpsertResult,
} from '../repositories/event.repository';
import { CreateEventInput } from '../validators/event.validator';

import { AppError } from './app-error';
import { UserClientService } from './user-client.service';

export class EventService {
  constructor(
    private readonly eventRepository = new EventRepository(),
    private readonly userClient = new UserClientService(),
  ) {}

  async create(organizerId: string, input: CreateEventInput): Promise<Event> {
    if (!organizerId) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    const startDate = new Date(input.startDate);
    if (!Number.isFinite(startDate.getTime())) {
      throw new AppError('startDate is invalid', 400, 'INVALID_START_DATE');
    }

    let validation;
    try {
      validation = await this.userClient.validateUser(organizerId);
    } catch (error) {
      throw new AppError(
        error instanceof Error ? error.message : 'User validation service unavailable',
        503,
        'USER_VALIDATION_UNAVAILABLE',
      );
    }
    if (validation.status === 'absent') {
      throw new AppError('Organizer not found', 404, 'ORGANIZER_NOT_FOUND');
    }
    if (validation.status !== 'valid') {
      throw new AppError('User validation service unavailable', 503, 'USER_VALIDATION_UNAVAILABLE');
    }

    return this.eventRepository.create({
      ...input,
      organizerId,
      startDate,
      endDate: input.endDate ? new Date(input.endDate) : undefined,
    });
  }

  async getById(id: string): Promise<Event> {
    const event = await this.eventRepository.findById(id);
    if (!event) {
      throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
    }
    return event;
  }

  async list(filters: { hobbyId?: string; city?: string; status?: EventStatus }): Promise<Event[]> {
    return this.eventRepository.list(filters);
  }

  async findNearby(lat: number, lng: number, radiusKm = 25): Promise<NearbyEvent[]> {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new AppError('Invalid latitude value', 400, 'INVALID_LATITUDE');
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new AppError('Invalid longitude value', 400, 'INVALID_LONGITUDE');
    }
    if (!Number.isFinite(radiusKm) || radiusKm <= 0) {
      throw new AppError('Invalid radius value', 400, 'INVALID_RADIUS');
    }

    return this.eventRepository.findNearby(lat, lng, radiusKm);
  }

  async rsvp(
    eventId: string,
    userId: string,
    status: RsvpStatus = RsvpStatus.GOING,
  ): Promise<RsvpUpsertResult> {
    if (!userId) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }
    if (!eventId) {
      throw new AppError('Event ID is required', 400, 'INVALID_EVENT_ID');
    }

    return this.eventRepository.upsertRsvp(eventId, userId, status);
  }

  async deleteRsvp(eventId: string, userId: string): Promise<RsvpDeleteResult> {
    if (!userId) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }
    if (!eventId) {
      throw new AppError('Event ID is required', 400, 'INVALID_EVENT_ID');
    }

    return this.eventRepository.deleteRsvp(eventId, userId);
  }

  async getRsvps(eventId: string, status?: RsvpStatus): Promise<Rsvp[]> {
    if (!eventId) {
      throw new AppError('Event ID is required', 400, 'INVALID_EVENT_ID');
    }
    await this.getById(eventId);
    return this.eventRepository.findRsvpsByEventId(eventId, status);
  }

  async getUserRsvp(eventId: string, userId: string): Promise<Rsvp | null> {
    if (!userId) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }
    if (!eventId) {
      throw new AppError('Event ID is required', 400, 'INVALID_EVENT_ID');
    }
    return this.eventRepository.findUserRsvp(eventId, userId);
  }

  async update(id: string, organizerId: string, input: Record<string, unknown>): Promise<Event> {
    const event = await this.getById(id);
    if (event.organizerId !== organizerId) {
      throw new AppError('Only the organizer may update this event', 403, 'FORBIDDEN');
    }
    if (event.status === 'CANCELLED') {
      throw new AppError('Cancelled events cannot be updated', 409, 'EVENT_CANCELLED');
    }

    const data: Record<string, unknown> = { ...input };
    if (typeof data.startDate === 'string') data.startDate = new Date(data.startDate);
    if (typeof data.endDate === 'string') data.endDate = new Date(data.endDate);
    if (
      data.endDate instanceof Date &&
      data.startDate instanceof Date &&
      data.endDate <= data.startDate
    ) {
      throw new AppError('endDate must be after startDate', 400, 'INVALID_EVENT_DATES');
    }

    if (typeof data.maxAttendees === 'number' && data.maxAttendees < event.currentAttendees) {
      throw new AppError(
        'maxAttendees cannot be less than current attendees count',
        400,
        'INVALID_MAX_ATTENDEES',
      );
    }

    return this.eventRepository.update(id, data);
  }

  async cancel(id: string, organizerId: string, reason?: string): Promise<Event> {
    const event = await this.getById(id);
    if (event.organizerId !== organizerId) {
      throw new AppError('Only the organizer may cancel this event', 403, 'FORBIDDEN');
    }
    if (event.status === 'CANCELLED') {
      return event;
    }
    return this.eventRepository.cancel(id, reason);
  }
}
