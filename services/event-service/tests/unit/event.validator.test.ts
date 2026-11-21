import {
  createEventSchema,
  nearbyQuerySchema,
  rsvpSchema,
  updateEventSchema,
} from '../../src/validators/event.validator';

describe('Event validators', () => {
  describe('createEventSchema', () => {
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
  });

  describe('updateEventSchema', () => {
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

  describe('nearbyQuerySchema', () => {
    it('accepts valid latitude and longitude and applies default 25km radius', () => {
      const parsed = nearbyQuerySchema.safeParse({
        latitude: '37.7749',
        longitude: '-122.4194',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.latitude).toBe(37.7749);
        expect(parsed.data.longitude).toBe(-122.4194);
        expect(parsed.data.radiusKm).toBe(25);
      }
    });

    it('supports lat, lng and radius aliases', () => {
      const parsed = nearbyQuerySchema.safeParse({
        lat: '40.7128',
        lng: '-74.0060',
        radius: '10',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.latitude).toBe(40.7128);
        expect(parsed.data.longitude).toBe(-74.006);
        expect(parsed.data.radiusKm).toBe(10);
      }
    });

    it('rejects missing coordinates', () => {
      expect(nearbyQuerySchema.safeParse({}).success).toBe(false);
      expect(nearbyQuerySchema.safeParse({ latitude: 10 }).success).toBe(false);
      expect(nearbyQuerySchema.safeParse({ longitude: 20 }).success).toBe(false);
    });

    it('rejects out-of-range coordinates or non-positive radius', () => {
      expect(
        nearbyQuerySchema.safeParse({
          latitude: 95,
          longitude: 0,
        }).success,
      ).toBe(false);

      expect(
        nearbyQuerySchema.safeParse({
          latitude: 0,
          longitude: 190,
        }).success,
      ).toBe(false);

      expect(
        nearbyQuerySchema.safeParse({
          latitude: 0,
          longitude: 0,
          radius: -5,
        }).success,
      ).toBe(false);
    });
  });

  describe('rsvpSchema', () => {
    it('defaults to GOING when body is empty or status omitted', () => {
      const result = rsvpSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.status).toBe('GOING');
      }
    });

    it('accepts GOING, MAYBE, and NOT_GOING statuses in a case-insensitive manner', () => {
      expect(rsvpSchema.safeParse({ status: 'GOING' }).data?.status).toBe('GOING');
      expect(rsvpSchema.safeParse({ status: 'going' }).data?.status).toBe('GOING');
      expect(rsvpSchema.safeParse({ status: 'MAYBE' }).data?.status).toBe('MAYBE');
      expect(rsvpSchema.safeParse({ status: 'maybe' }).data?.status).toBe('MAYBE');
      expect(rsvpSchema.safeParse({ status: 'NOT_GOING' }).data?.status).toBe('NOT_GOING');
      expect(rsvpSchema.safeParse({ status: 'not_going' }).data?.status).toBe('NOT_GOING');
    });

    it('rejects unrecognized statuses', () => {
      expect(rsvpSchema.safeParse({ status: 'ATTENDING' }).success).toBe(false);
      expect(rsvpSchema.safeParse({ status: 'DECLINED' }).success).toBe(false);
      expect(rsvpSchema.safeParse({ status: 'YES' }).success).toBe(false);
    });
  });
});
