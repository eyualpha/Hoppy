import { randomUUID } from 'crypto';

export const EVENT_VERSION = 1 as const;
export const DOMAIN_EVENT_EXCHANGE = 'hoppy_topic_exchange';

export enum DomainEvents {
  USER_REGISTERED = 'user.registered',
  USER_UPDATED = 'user.updated',
  EVENT_CREATED = 'event.created',
  EVENT_UPDATED = 'event.updated',
  EVENT_CANCELLED = 'event.cancelled',
  EVENT_RSVP_ADDED = 'event.rsvp.added',
  REVIEW_CREATED = 'review.created',
}

export interface BaseEvent<T> {
  eventId: string;
  eventType: DomainEvents;
  timestamp: string;
  version: typeof EVENT_VERSION;
  data: T;
  traceparent?: string;
  correlationId?: string;
}

export interface UserRegisteredPayload {
  userId: string;
  email: string;
  username: string;
  interests: string[];
}

export type UserUpdatedPayload = UserRegisteredPayload;

export interface EventCreatedPayload {
  id: string;
  title: string;
  description: string;
  hobbyId: string;
  organizerId: string;
  location: {
    city: string;
    address: string;
    lat: number;
    lng: number;
  };
  startDate: string;
  maxAttendees: number;
}

export interface EventCancelledPayload {
  eventId: string;
  organizerId: string;
  reason?: string;
  attendees?: Array<{
    userId: string;
    status: 'GOING' | 'MAYBE' | 'NOT_GOING';
  }>;
}

export interface EventRsvpAddedPayload {
  eventId: string;
  userId: string;
  status: 'GOING' | 'MAYBE' | 'NOT_GOING';
}

export interface EventUpdatedPayload {
  id: string;
  [key: string]: unknown;
}

export interface ReviewCreatedPayload {
  targetId: string;
  targetType: 'EVENT' | 'HOBBY';
  rating: number;
  aggregateAvg: number;
}

export interface DomainEventPayloads {
  [DomainEvents.USER_REGISTERED]: UserRegisteredPayload;
  [DomainEvents.USER_UPDATED]: UserUpdatedPayload;
  [DomainEvents.EVENT_CREATED]: EventCreatedPayload;
  [DomainEvents.EVENT_UPDATED]: EventUpdatedPayload;
  [DomainEvents.EVENT_CANCELLED]: EventCancelledPayload;
  [DomainEvents.EVENT_RSVP_ADDED]: EventRsvpAddedPayload;
  [DomainEvents.REVIEW_CREATED]: ReviewCreatedPayload;
}

export type DomainEventType = keyof DomainEventPayloads;
export type DomainEvent = {
  [TEventType in DomainEventType]: BaseEvent<DomainEventPayloads[TEventType]> & {
    eventType: TEventType;
  };
}[DomainEventType];

export type UserRegisteredEvent = Extract<DomainEvent, { eventType: DomainEvents.USER_REGISTERED }>;
export type UserUpdatedEvent = Extract<DomainEvent, { eventType: DomainEvents.USER_UPDATED }>;
export type EventCreatedEvent = Extract<DomainEvent, { eventType: DomainEvents.EVENT_CREATED }>;
export type EventUpdatedEvent = Extract<DomainEvent, { eventType: DomainEvents.EVENT_UPDATED }>;
export type EventCancelledEvent = Extract<DomainEvent, { eventType: DomainEvents.EVENT_CANCELLED }>;
export type EventRsvpAddedEvent = Extract<
  DomainEvent,
  { eventType: DomainEvents.EVENT_RSVP_ADDED }
>;
export type ReviewCreatedEvent = Extract<DomainEvent, { eventType: DomainEvents.REVIEW_CREATED }>;

export function createDomainEvent<TEventType extends DomainEventType>(
  eventType: TEventType,
  data: DomainEventPayloads[TEventType],
): Extract<DomainEvent, { eventType: TEventType }> {
  return {
    eventId: randomUUID(),
    eventType,
    timestamp: new Date().toISOString(),
    version: EVENT_VERSION,
    data,
  } as Extract<DomainEvent, { eventType: TEventType }>;
}

export function parseDomainEvent(value: unknown): DomainEvent {
  if (!isRecord(value)) {
    throw new Error('Domain event must be a JSON object');
  }
  if (typeof value.eventId !== 'string' || !isUuid(value.eventId)) {
    throw new Error('Domain event eventId must be a UUID');
  }
  if (typeof value.timestamp !== 'string' || !isIsoTimestamp(value.timestamp)) {
    throw new Error('Domain event timestamp must be an ISO-8601 timestamp');
  }
  if (value.version !== EVENT_VERSION) {
    throw new Error(`Unsupported domain event version: ${String(value.version)}`);
  }
  if (!isRecord(value.data)) {
    throw new Error('Domain event data must be a JSON object');
  }

  switch (value.eventType) {
    case DomainEvents.USER_REGISTERED:
    case DomainEvents.USER_UPDATED:
      if (
        !isNonEmptyString(value.data.userId) ||
        !isNonEmptyString(value.data.email) ||
        !isNonEmptyString(value.data.username) ||
        !isStringArray(value.data.interests)
      ) {
        throw new Error(`${value.eventType} has an invalid payload`);
      }
      break;
    case DomainEvents.EVENT_CREATED:
      if (
        !isNonEmptyString(value.data.id) ||
        !isNonEmptyString(value.data.title) ||
        typeof value.data.description !== 'string' ||
        !isNonEmptyString(value.data.hobbyId) ||
        !isNonEmptyString(value.data.organizerId) ||
        !isRecord(value.data.location) ||
        !isNonEmptyString(value.data.location.city) ||
        typeof value.data.location.address !== 'string' ||
        !isFiniteNumber(value.data.location.lat) ||
        !isFiniteNumber(value.data.location.lng) ||
        !isIsoTimestamp(value.data.startDate) ||
        !Number.isInteger(value.data.maxAttendees) ||
        Number(value.data.maxAttendees) < 1
      ) {
        throw new Error(`${value.eventType} has an invalid payload`);
      }
      break;
    case DomainEvents.EVENT_CANCELLED:
      if (
        !isNonEmptyString(value.data.eventId) ||
        !isNonEmptyString(value.data.organizerId) ||
        (value.data.reason !== undefined && typeof value.data.reason !== 'string') ||
        (value.data.attendees !== undefined &&
          (!Array.isArray(value.data.attendees) ||
            !value.data.attendees.every(
              (a) =>
                isRecord(a) &&
                isNonEmptyString(a.userId) &&
                ['GOING', 'MAYBE', 'NOT_GOING'].includes(a.status as string),
            )))
      ) {
        throw new Error(`${value.eventType} has an invalid payload`);
      }
      break;
    case DomainEvents.EVENT_UPDATED:
      if (!isNonEmptyString(value.data.id)) {
        throw new Error(`${value.eventType} has an invalid payload`);
      }
      break;
    case DomainEvents.EVENT_RSVP_ADDED:
      if (
        !isNonEmptyString(value.data.eventId) ||
        !isNonEmptyString(value.data.userId) ||
        !['GOING', 'MAYBE', 'NOT_GOING'].includes(value.data.status as string)
      ) {
        throw new Error(`${value.eventType} has an invalid payload`);
      }
      break;
    case DomainEvents.REVIEW_CREATED:
      if (
        !isNonEmptyString(value.data.targetId) ||
        (value.data.targetType !== 'EVENT' && value.data.targetType !== 'HOBBY') ||
        value.data.newRating !== undefined ||
        !Number.isInteger(value.data.rating) ||
        Number(value.data.rating) < 1 ||
        Number(value.data.rating) > 5 ||
        !isFiniteNumber(value.data.aggregateAvg) ||
        Number(value.data.aggregateAvg) < 1 ||
        Number(value.data.aggregateAvg) > 5
      ) {
        throw new Error(`${value.eventType} has an invalid payload`);
      }
      break;
    default:
      throw new Error(`Unsupported domain event type: ${String(value.eventType)}`);
  }

  return value as unknown as DomainEvent;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export * from './rabbitmq-publisher';
export * from './rabbitmq-consumer';
export * from './fixtures';
