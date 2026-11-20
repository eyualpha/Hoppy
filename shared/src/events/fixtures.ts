import { DomainEvents, type DomainEvent } from './index';

export const DOMAIN_EVENT_FIXTURES: readonly DomainEvent[] = [
  {
    eventId: '6a727c62-9c2a-48ef-ae25-7bd389091769',
    eventType: DomainEvents.USER_REGISTERED,
    timestamp: '2026-01-15T12:00:00.000Z',
    version: 1,
    data: {
      userId: '5c2c439b-f5d2-48a2-a12b-f0e96e7df019',
      email: 'alex@example.com',
      username: 'alex',
      interests: ['hiking', 'photography'],
    },
  },
  {
    eventId: 'e0e577f0-392c-41ed-9166-38a3ee729e0e',
    eventType: DomainEvents.USER_UPDATED,
    timestamp: '2026-01-15T12:01:00.000Z',
    version: 1,
    data: {
      userId: '5c2c439b-f5d2-48a2-a12b-f0e96e7df019',
      email: 'alex@example.com',
      username: 'alex',
      interests: ['cycling'],
    },
  },
  {
    eventId: '0da4816a-1547-4a2d-becd-7c24aa1e745e',
    eventType: DomainEvents.EVENT_CREATED,
    timestamp: '2026-01-15T12:02:00.000Z',
    version: 1,
    data: {
      id: 'event-123',
      title: 'Weekend hike',
      description: 'A beginner-friendly trail walk',
      hobbyId: 'hiking',
      organizerId: '5c2c439b-f5d2-48a2-a12b-f0e96e7df019',
      location: { city: 'Portland', address: 'Forest Park', lat: 45.572, lng: -122.726 },
      startDate: '2026-02-01T09:00:00.000Z',
      maxAttendees: 20,
    },
  },
  {
    eventId: '03a42e67-1c3e-45c4-99ec-2adf3802c99e',
    eventType: DomainEvents.EVENT_CANCELLED,
    timestamp: '2026-01-15T12:03:00.000Z',
    version: 1,
    data: {
      eventId: 'event-123',
      organizerId: '5c2c439b-f5d2-48a2-a12b-f0e96e7df019',
      reason: 'Severe weather',
    },
  },
  {
    eventId: 'e4e79785-c439-44b2-8862-429c7f068bc1',
    eventType: DomainEvents.REVIEW_CREATED,
    timestamp: '2026-01-15T12:04:00.000Z',
    version: 1,
    data: {
      targetId: 'event-123',
      targetType: 'EVENT',
      rating: 5,
      aggregateAvg: 4.75,
    },
  },
];
