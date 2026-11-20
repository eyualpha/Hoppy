import { createEventSchema, updateEventSchema } from '../../src/validators/event.validator';

describe('Event validators', () => {
  it('accepts a complete flat or nested location payload', () => {
    const result = createEventSchema.safeParse({
      title: 'Saturday hike',
      description: 'A friendly trail hike',
      hobbyId: 'hiking',
      city: 'Portland',
      address: 'Forest Park',
      latitude: 45.572,
      longitude: -122.726,
      startDate: '2026-12-01T09:00:00.000Z',
      maxAttendees: 20,
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing location and invalid coordinates', () => {
    expect(
      createEventSchema.safeParse({
        title: 'Saturday hike',
        description: 'A friendly trail hike',
        hobbyId: 'hiking',
        latitude: 91,
        startDate: '2026-12-01T09:00:00.000Z',
        maxAttendees: 20,
      }).success,
    ).toBe(false);
  });

  it('accepts organizer-safe lifecycle updates', () => {
    expect(
      updateEventSchema.safeParse({
        title: 'Updated hike',
        status: 'PUBLISHED',
        maxAttendees: 25,
      }).success,
    ).toBe(true);
  });
});
