import { createDomainEvent, DomainEvents, EVENT_VERSION, parseDomainEvent } from '../src/events';

describe('Domain Events Factory & Parser', () => {
  it('creates domain events with version, UUID and timestamp', () => {
    const event = createDomainEvent(DomainEvents.USER_REGISTERED, {
      userId: '123e4567-e89b-12d3-a456-426614174000',
      email: 'alex@example.com',
      username: 'alex',
      interests: ['hiking', 'photography'],
    });

    expect(event.version).toBe(EVENT_VERSION);
    expect(event.eventType).toBe(DomainEvents.USER_REGISTERED);
    expect(event.eventId).toBeDefined();
    expect(event.timestamp).toBeDefined();
    expect(event.data.username).toBe('alex');
  });

  it('parses valid domain events across event types', () => {
    const validEvents = [
      createDomainEvent(DomainEvents.USER_REGISTERED, {
        userId: '123e4567-e89b-12d3-a456-426614174000',
        email: 'alex@example.com',
        username: 'alex',
        interests: ['hiking'],
      }),
      createDomainEvent(DomainEvents.USER_UPDATED, {
        userId: '123e4567-e89b-12d3-a456-426614174000',
        email: 'alex.updated@example.com',
        username: 'alex_up',
        interests: ['gaming'],
      }),
      createDomainEvent(DomainEvents.EVENT_CREATED, {
        id: '123e4567-e89b-12d3-a456-426614174001',
        title: 'Morning Hike',
        description: 'Greenbelt trail walk',
        hobbyId: 'hiking-hobby',
        organizerId: '123e4567-e89b-12d3-a456-426614174000',
        location: {
          city: 'Austin',
          address: 'Barton Springs Rd',
          lat: 30.26,
          lng: -97.74,
        },
        startDate: new Date().toISOString(),
        maxAttendees: 20,
      }),
      createDomainEvent(DomainEvents.EVENT_UPDATED, {
        id: '123e4567-e89b-12d3-a456-426614174001',
        title: 'Morning Hike (Updated)',
        status: 'PUBLISHED',
      }),
      createDomainEvent(DomainEvents.EVENT_CANCELLED, {
        eventId: '123e4567-e89b-12d3-a456-426614174001',
        organizerId: '123e4567-e89b-12d3-a456-426614174000',
        reason: 'Heavy rain storm',
      }),
      createDomainEvent(DomainEvents.EVENT_RSVP_ADDED, {
        eventId: '123e4567-e89b-12d3-a456-426614174001',
        userId: '123e4567-e89b-12d3-a456-426614174002',
        status: 'GOING',
      }),
      createDomainEvent(DomainEvents.REVIEW_CREATED, {
        targetId: '123e4567-e89b-12d3-a456-426614174001',
        targetType: 'EVENT',
        rating: 5,
        aggregateAvg: 4.8,
      }),
    ];

    for (const evt of validEvents) {
      const parsed = parseDomainEvent(evt);
      expect(parsed.eventId).toBe(evt.eventId);
    }
  });

  it('rejects invalid payloads with descriptive errors', () => {
    expect(() => parseDomainEvent(null)).toThrow('Domain event must be a JSON object');
    expect(() => parseDomainEvent({ eventId: 'not-a-uuid' })).toThrow('must be a UUID');
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: 'invalid-time',
      }),
    ).toThrow('must be an ISO-8601 timestamp');
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: 99,
      }),
    ).toThrow('Unsupported domain event version');
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        data: 'not-an-object',
      }),
    ).toThrow('data must be a JSON object');

    // Invalid USER_REGISTERED
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        eventType: DomainEvents.USER_REGISTERED,
        data: { userId: '' },
      }),
    ).toThrow('invalid payload');

    // Invalid EVENT_CREATED
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        eventType: DomainEvents.EVENT_CREATED,
        data: { id: '' },
      }),
    ).toThrow('invalid payload');

    // Invalid EVENT_UPDATED
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        eventType: DomainEvents.EVENT_UPDATED,
        data: { id: '' },
      }),
    ).toThrow('invalid payload');

    // Invalid EVENT_CANCELLED
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        eventType: DomainEvents.EVENT_CANCELLED,
        data: { eventId: '' },
      }),
    ).toThrow('invalid payload');

    // Invalid EVENT_RSVP_ADDED
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        eventType: DomainEvents.EVENT_RSVP_ADDED,
        data: { eventId: '', userId: '', status: 'INVALID' },
      }),
    ).toThrow('invalid payload');

    // Invalid REVIEW_CREATED
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        eventType: DomainEvents.REVIEW_CREATED,
        data: { targetId: '', targetType: 'UNKNOWN', rating: 99 },
      }),
    ).toThrow('invalid payload');

    // Unknown eventType
    expect(() =>
      parseDomainEvent({
        eventId: '123e4567-e89b-12d3-a456-426614174000',
        timestamp: new Date().toISOString(),
        version: EVENT_VERSION,
        eventType: 'UNKNOWN_EVENT_TYPE' as unknown as DomainEvents,
        data: {},
      }),
    ).toThrow('Unsupported domain event type');
  });
});
