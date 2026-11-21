import { createDomainEvent, DomainEvents, type DomainEvent } from '@hoppy/shared';

import { prisma as defaultPrisma } from '../config/database';
import { EventStatus, Prisma, PrismaClient, Event } from '../generated/prisma';

export interface CreateEventData {
  title: string;
  description: string;
  hobbyId: string;
  organizerId: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  startDate: Date;
  endDate?: Date;
  maxAttendees: number;
}

export class EventRepository {
  constructor(private readonly prisma: PrismaClient = defaultPrisma) {}

  async create(data: CreateEventData): Promise<Event> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          title: data.title,
          description: data.description,
          hobbyId: data.hobbyId,
          organizerId: data.organizerId,
          city: data.city,
          address: data.address,
          latitude: data.latitude,
          longitude: data.longitude,
          startDate: data.startDate,
          endDate: data.endDate,
          maxAttendees: data.maxAttendees,
        },
      });

      const domainEvent = createDomainEvent(DomainEvents.EVENT_CREATED, {
        id: event.id,
        title: event.title,
        description: event.description,
        hobbyId: event.hobbyId,
        organizerId: event.organizerId,
        location: {
          city: event.city,
          address: event.address,
          lat: event.latitude,
          lng: event.longitude,
        },
        startDate: event.startDate.toISOString(),
        maxAttendees: event.maxAttendees,
      });
      await this.createOutboxEvent(tx, domainEvent);
      return event;
    });
  }

  async findById(id: string): Promise<Event | null> {
    return this.prisma.event.findUnique({ where: { id } });
  }

  async list(
    filters: {
      hobbyId?: string;
      city?: string;
      status?: EventStatus;
    } = {},
  ): Promise<Event[]> {
    return this.prisma.event.findMany({
      where: {
        ...(filters.hobbyId ? { hobbyId: filters.hobbyId } : {}),
        ...(filters.city ? { city: { contains: filters.city, mode: 'insensitive' } } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
      orderBy: { startDate: 'asc' },
    });
  }

  async update(id: string, data: Record<string, unknown>): Promise<Event> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.update({ where: { id }, data: data as Prisma.EventUpdateInput });
      const domainEvent = createDomainEvent(DomainEvents.EVENT_UPDATED, {
        id: event.id,
      });
      await this.createOutboxEvent(tx, domainEvent);
      return event;
    });
  }

  async cancel(id: string, reason?: string): Promise<Event> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
      const domainEvent = createDomainEvent(DomainEvents.EVENT_CANCELLED, {
        eventId: event.id,
        organizerId: event.organizerId,
        reason,
      });
      await this.createOutboxEvent(tx, domainEvent);
      return event;
    });
  }

  async findPendingOutboxEvents(
    limit = 25,
  ): Promise<Array<{ eventId: string; eventType: string; payload: Prisma.JsonValue }>> {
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

  private async createOutboxEvent(tx: Prisma.TransactionClient, event: DomainEvent): Promise<void> {
    await tx.outboxEvent.create({
      data: {
        eventId: event.eventId,
        eventType: event.eventType,
        payload: JSON.parse(JSON.stringify(event)) as Prisma.InputJsonValue,
      },
    });
  }
}
