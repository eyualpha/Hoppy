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
  version: number;
  data: T;
}

export interface UserRegisteredPayload {
  userId: string;
  email: string;
  username: string;
  interests: string[];
}

export type UserRegisteredEvent = BaseEvent<UserRegisteredPayload>;

export interface UserUpdatedPayload {
  userId: string;
  email: string;
  username: string;
  interests: string[];
}

export type UserUpdatedEvent = BaseEvent<UserUpdatedPayload>;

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

export type EventCreatedEvent = BaseEvent<EventCreatedPayload>;

export interface EventCancelledPayload {
  eventId: string;
  organizerId: string;
  reason?: string;
}

export type EventCancelledEvent = BaseEvent<EventCancelledPayload>;

export interface ReviewCreatedPayload {
  targetId: string;
  targetType: 'EVENT' | 'HOBBY';
  rating: number;
  aggregateAvg: number;
}

export type ReviewCreatedEvent = BaseEvent<ReviewCreatedPayload>;
