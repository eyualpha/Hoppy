import {
  createDomainEvent,
  DOMAIN_EVENT_FIXTURES,
  DomainEvents,
  parseDomainEvent,
} from '@hoppy/shared';

describe('shared domain event contracts', () => {
  it('accepts each shared fixture after JSON serialization for producer-consumer compatibility', () => {
    const eventIds = new Set<string>();

    for (const fixture of DOMAIN_EVENT_FIXTURES) {
      const consumerEvent = parseDomainEvent(JSON.parse(JSON.stringify(fixture)));
      expect(consumerEvent).toEqual(fixture);
      expect(eventIds.has(consumerEvent.eventId)).toBe(false);
      eventIds.add(consumerEvent.eventId);
    }
  });

  it('creates a uniquely identified, versioned user event with the cache invalidation fields', () => {
    const event = createDomainEvent(DomainEvents.USER_UPDATED, {
      userId: '5c2c439b-f5d2-48a2-a12b-f0e96e7df019',
      email: 'alex@example.com',
      username: 'alex',
      interests: ['cycling'],
    });
    const secondEvent = createDomainEvent(DomainEvents.USER_UPDATED, event.data);

    expect(event.eventId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(secondEvent.eventId).not.toBe(event.eventId);
    expect(event.version).toBe(1);
    expect(event.timestamp).toEqual(expect.any(String));
    expect(parseDomainEvent(event).data).toEqual({
      userId: '5c2c439b-f5d2-48a2-a12b-f0e96e7df019',
      email: 'alex@example.com',
      username: 'alex',
      interests: ['cycling'],
    });
  });

  it('rejects unknown versions and the legacy review newRating field', () => {
    expect(() => parseDomainEvent({ ...DOMAIN_EVENT_FIXTURES[0], version: 2 })).toThrow(
      'Unsupported domain event version: 2',
    );

    const review = DOMAIN_EVENT_FIXTURES.find(
      (fixture) => fixture.eventType === DomainEvents.REVIEW_CREATED,
    );
    if (!review) {
      throw new Error('Review fixture is missing');
    }
    expect(() =>
      parseDomainEvent({
        ...review,
        data: { ...review.data, newRating: 5 },
      }),
    ).toThrow('review.created has an invalid payload');
  });
});
