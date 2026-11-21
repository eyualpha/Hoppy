import { z } from 'zod';

const isoDate = z.string().datetime({ offset: true });

export const createEventSchema = z
  .object({
    title: z.string().trim().min(3).max(255),
    description: z.string().trim().min(1).max(5000),
    hobbyId: z.string().trim().min(1),
    city: z.string().trim().min(1).max(100).optional(),
    address: z.string().trim().min(1).max(500).optional(),
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
    location: z
      .object({
        city: z.string().trim().min(1).max(100).optional(),
        address: z.string().trim().min(1).max(500),
        lat: z.number().finite().min(-90).max(90).optional(),
        lng: z.number().finite().min(-180).max(180).optional(),
        latitude: z.number().finite().min(-90).max(90).optional(),
        longitude: z.number().finite().min(-180).max(180).optional(),
      })
      .optional(),
    startDate: isoDate,
    endDate: isoDate.optional(),
    maxAttendees: z.number().int().min(1).max(100000),
  })
  .superRefine((value, ctx) => {
    const latitude = value.latitude ?? value.location?.lat ?? value.location?.latitude;
    const longitude = value.longitude ?? value.location?.lng ?? value.location?.longitude;
    const city = value.city ?? value.location?.city;
    const address = value.address ?? value.location?.address;
    if (latitude === undefined || longitude === undefined || !city || !address) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Location city, address, latitude and longitude are required',
      });
    }
    if (value.endDate && new Date(value.endDate) <= new Date(value.startDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'endDate must be after startDate',
      });
    }
  })
  .transform((value) => ({
    title: value.title,
    description: value.description,
    hobbyId: value.hobbyId,
    city: value.city ?? value.location?.city ?? '',
    address: value.address ?? value.location?.address ?? '',
    latitude: value.latitude ?? value.location?.lat ?? value.location?.latitude ?? 0,
    longitude: value.longitude ?? value.location?.lng ?? value.location?.longitude ?? 0,
    startDate: value.startDate,
    endDate: value.endDate,
    maxAttendees: value.maxAttendees,
  }));

export const updateEventSchema = z.object({
  title: z.string().trim().min(3).max(255).optional(),
  description: z.string().trim().min(1).max(5000).optional(),
  city: z.string().trim().min(1).max(100).optional(),
  address: z.string().trim().min(1).max(500).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  maxAttendees: z.number().int().min(1).max(100000).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'COMPLETED']).optional(),
});

export const cancelEventSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
});

export const rsvpStatusEnum = z.enum(['GOING', 'MAYBE', 'NOT_GOING']);

export const rsvpSchema = z.object({
  status: z
    .preprocess((val) => (typeof val === 'string' ? val.toUpperCase() : val), rsvpStatusEnum)
    .default('GOING'),
});

export const nearbyQuerySchema = z
  .object({
    latitude: z.coerce.number().finite().min(-90).max(90).optional(),
    lat: z.coerce.number().finite().min(-90).max(90).optional(),
    longitude: z.coerce.number().finite().min(-180).max(180).optional(),
    lng: z.coerce.number().finite().min(-180).max(180).optional(),
    radius: z.coerce.number().finite().positive().max(20000).optional(),
    radiusKm: z.coerce.number().finite().positive().max(20000).optional(),
  })
  .superRefine((val, ctx) => {
    const latitude = val.latitude ?? val.lat;
    const longitude = val.longitude ?? val.lng;
    if (latitude === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latitude'],
        message: 'latitude is required',
      });
    }
    if (longitude === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['longitude'],
        message: 'longitude is required',
      });
    }
  })
  .transform((val) => ({
    latitude: (val.latitude ?? val.lat)!,
    longitude: (val.longitude ?? val.lng)!,
    radiusKm: val.radius ?? val.radiusKm ?? 25,
  }));

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type RsvpInput = z.infer<typeof rsvpSchema>;
export type NearbyQueryParams = z.infer<typeof nearbyQuerySchema>;
