import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Hoppy Event Service API',
      version: '1.0.0',
      description:
        'Event scheduling, lifecycle management, atomic RSVP capacity, and geospatial discovery for the Hoppy platform',
      contact: {
        name: 'Hoppy Platform Engineering Team',
      },
    },
    servers: [
      {
        url: 'http://localhost:4003',
        description: 'Development server (direct)',
      },
      {
        url: 'http://localhost:3000',
        description: 'Development server (via API Gateway)',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Access token issued upon login',
        },
        gatewayUserId: {
          type: 'apiKey',
          in: 'header',
          name: 'x-user-id',
          description: 'Internal authenticated user identifier injected by API Gateway',
        },
      },
      schemas: {
        EventStatus: {
          type: 'string',
          enum: ['DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED'],
          example: 'PUBLISHED',
        },
        RsvpStatus: {
          type: 'string',
          enum: ['GOING', 'MAYBE', 'NOT_GOING'],
          example: 'GOING',
        },
        Event: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid', example: '123e4567-e89b-12d3-a456-426614174000' },
            title: { type: 'string', example: 'Sunset Bouldering at Castle Rock' },
            description: {
              type: 'string',
              example: 'Casual outdoor bouldering session for all grades.',
            },
            hobbyId: { type: 'string', example: '507f1f77bcf86cd799439011' },
            organizerId: {
              type: 'string',
              format: 'uuid',
              example: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
            },
            city: { type: 'string', example: 'San Francisco' },
            address: { type: 'string', example: 'Castle Rock State Park' },
            latitude: { type: 'number', format: 'float', example: 37.2309 },
            longitude: { type: 'number', format: 'float', example: -122.0965 },
            startDate: { type: 'string', format: 'date-time', example: '2026-11-05T17:00:00.000Z' },
            endDate: {
              type: 'string',
              format: 'date-time',
              nullable: true,
              example: '2026-11-05T20:00:00.000Z',
            },
            maxAttendees: { type: 'integer', minimum: 1, example: 12 },
            currentAttendees: { type: 'integer', minimum: 0, example: 3 },
            status: { $ref: '#/components/schemas/EventStatus' },
            averageRating: { type: 'number', format: 'float', example: 4.8 },
            imageUrl: { type: 'string', format: 'uri', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        NearbyEvent: {
          allOf: [
            { $ref: '#/components/schemas/Event' },
            {
              type: 'object',
              properties: {
                distance_km: {
                  type: 'number',
                  format: 'float',
                  description: 'Calculated distance from query coordinates in kilometers',
                  example: 4.25,
                },
              },
            },
          ],
        },
        Rsvp: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid', example: 'e4e79785-c439-44b2-8862-429c7f068bc1' },
            eventId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174000',
            },
            userId: {
              type: 'string',
              format: 'uuid',
              example: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
            },
            status: { $ref: '#/components/schemas/RsvpStatus' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        CreateEventRequest: {
          type: 'object',
          required: ['title', 'description', 'hobbyId', 'startDate', 'maxAttendees'],
          properties: {
            title: { type: 'string', minLength: 3, maxLength: 255, example: 'Saturday Trail Run' },
            description: {
              type: 'string',
              minLength: 1,
              maxLength: 5000,
              example: 'Morning trail run through Forest Park.',
            },
            hobbyId: { type: 'string', example: '507f1f77bcf86cd799439011' },
            city: { type: 'string', example: 'Portland' },
            address: { type: 'string', example: 'Forest Park North Ridge Trailhead' },
            latitude: { type: 'number', minimum: -90, maximum: 90, example: 45.572 },
            longitude: { type: 'number', minimum: -180, maximum: 180, example: -122.726 },
            location: {
              type: 'object',
              properties: {
                city: { type: 'string' },
                address: { type: 'string' },
                lat: { type: 'number' },
                lng: { type: 'number' },
              },
            },
            startDate: { type: 'string', format: 'date-time', example: '2026-12-01T09:00:00.000Z' },
            endDate: {
              type: 'string',
              format: 'date-time',
              nullable: true,
              example: '2026-12-01T12:00:00.000Z',
            },
            maxAttendees: { type: 'integer', minimum: 1, maximum: 100000, example: 20 },
          },
        },
        UpdateEventRequest: {
          type: 'object',
          properties: {
            title: { type: 'string', minLength: 3, maxLength: 255 },
            description: { type: 'string', minLength: 1, maxLength: 5000 },
            city: { type: 'string' },
            address: { type: 'string' },
            latitude: { type: 'number', minimum: -90, maximum: 90 },
            longitude: { type: 'number', minimum: -180, maximum: 180 },
            startDate: { type: 'string', format: 'date-time' },
            endDate: { type: 'string', format: 'date-time' },
            maxAttendees: { type: 'integer', minimum: 1 },
            status: { type: 'string', enum: ['DRAFT', 'PUBLISHED', 'COMPLETED'] },
          },
        },
        CancelEventRequest: {
          type: 'object',
          properties: {
            reason: { type: 'string', maxLength: 1000, example: 'Severe weather advisory' },
          },
        },
        RsvpRequest: {
          type: 'object',
          properties: {
            status: {
              $ref: '#/components/schemas/RsvpStatus',
              default: 'GOING',
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Validation failed' },
            errors: { type: 'object' },
            code: { type: 'string', example: 'EVENT_ERROR' },
          },
        },
      },
    },
    paths: {
      '/api/events': {
        post: {
          tags: ['Events'],
          summary: 'Create a new event',
          description:
            'Authenticated endpoint to create an event. Validates organizer existence with User Service and writes event.created to local outbox.',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateEventRequest' },
              },
            },
          },
          responses: {
            201: {
              description: 'Event created successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Event created successfully' },
                      data: {
                        type: 'object',
                        properties: { event: { $ref: '#/components/schemas/Event' } },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: 'Validation failed or invalid dates',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            401: {
              description: 'Authentication required',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            404: {
              description: 'Organizer not found in User Service',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            503: {
              description: 'User validation service unavailable',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        get: {
          tags: ['Events'],
          summary: 'List events',
          description:
            'Guest browse endpoint to list events with optional hobbyId, city, and status filters.',
          parameters: [
            {
              name: 'hobbyId',
              in: 'query',
              schema: { type: 'string' },
              description: 'Filter by hobby ID',
            },
            {
              name: 'city',
              in: 'query',
              schema: { type: 'string' },
              description: 'Filter by city (case-insensitive)',
            },
            {
              name: 'status',
              in: 'query',
              schema: { $ref: '#/components/schemas/EventStatus' },
              description: 'Filter by event status',
            },
          ],
          responses: {
            200: {
              description: 'List of matching events',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: {
                          events: { type: 'array', items: { $ref: '#/components/schemas/Event' } },
                        },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: 'Invalid status parameter',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/events/nearby': {
        get: {
          tags: ['Events'],
          summary: 'Geospatial event discovery',
          description:
            'Guest browse query calculating Haversine distance to find published events within a radius (default 25km, capped at 50 results).',
          parameters: [
            {
              name: 'latitude',
              in: 'query',
              required: true,
              schema: { type: 'number', minimum: -90, maximum: 90 },
              description: 'Search center latitude',
            },
            {
              name: 'longitude',
              in: 'query',
              required: true,
              schema: { type: 'number', minimum: -180, maximum: 180 },
              description: 'Search center longitude',
            },
            {
              name: 'radius',
              in: 'query',
              schema: { type: 'number', default: 25 },
              description: 'Search radius in kilometers',
            },
          ],
          responses: {
            200: {
              description: 'Nearby published events nearest-first',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: {
                          events: {
                            type: 'array',
                            items: { $ref: '#/components/schemas/NearbyEvent' },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: 'Missing or invalid coordinates/radius',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/events/{id}': {
        get: {
          tags: ['Events'],
          summary: 'Get event by ID',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            200: {
              description: 'Event details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: { event: { $ref: '#/components/schemas/Event' } },
                      },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Event not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        patch: {
          tags: ['Events'],
          summary: 'Update event details',
          description: 'Organizer-only endpoint to update event metadata and dates.',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/UpdateEventRequest' },
              },
            },
          },
          responses: {
            200: {
              description: 'Event updated successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Event updated successfully' },
                      data: {
                        type: 'object',
                        properties: { event: { $ref: '#/components/schemas/Event' } },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: 'Validation failed or invalid maxAttendees reduction',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            403: {
              description: 'Only the organizer may update this event',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            404: {
              description: 'Event not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            409: {
              description: 'Cancelled events cannot be updated',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        delete: {
          tags: ['Events'],
          summary: 'Cancel event',
          description: 'Organizer-only endpoint to cancel an event and publish event.cancelled.',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            200: {
              description: 'Event cancelled successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Event cancelled successfully' },
                      data: {
                        type: 'object',
                        properties: { event: { $ref: '#/components/schemas/Event' } },
                      },
                    },
                  },
                },
              },
            },
            403: {
              description: 'Only the organizer may cancel this event',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            404: {
              description: 'Event not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/events/{id}/cancel': {
        post: {
          tags: ['Events'],
          summary: 'Cancel event with optional reason',
          description:
            'Organizer-only endpoint to cancel event and emit event.cancelled domain event.',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CancelEventRequest' },
              },
            },
          },
          responses: {
            200: {
              description: 'Event cancelled successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Event cancelled successfully' },
                      data: {
                        type: 'object',
                        properties: { event: { $ref: '#/components/schemas/Event' } },
                      },
                    },
                  },
                },
              },
            },
            403: {
              description: 'Only the organizer may cancel this event',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            404: {
              description: 'Event not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/events/{id}/rsvps': {
        post: {
          tags: ['RSVP'],
          summary: 'RSVP to an event',
          description:
            'Atomic RSVP operation. Checks capacity with row lock. If event is full and status is GOING, returns 409 Conflict.',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RsvpRequest' },
              },
            },
          },
          responses: {
            200: {
              description: 'RSVP recorded successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'RSVP recorded successfully' },
                      data: {
                        type: 'object',
                        properties: {
                          rsvp: { $ref: '#/components/schemas/Rsvp' },
                          event: { $ref: '#/components/schemas/Event' },
                        },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: 'Validation failed',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            401: {
              description: 'Authentication required',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            404: {
              description: 'Event not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            409: {
              description: 'Event is at full capacity or event is cancelled',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        get: {
          tags: ['RSVP'],
          summary: 'List event RSVPs',
          description:
            'Guest browse endpoint returning all attendees and their RSVP status for the event.',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
            {
              name: 'status',
              in: 'query',
              schema: { $ref: '#/components/schemas/RsvpStatus' },
              description: 'Filter RSVPs by status',
            },
          ],
          responses: {
            200: {
              description: 'List of RSVPs',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: {
                          rsvps: { type: 'array', items: { $ref: '#/components/schemas/Rsvp' } },
                        },
                      },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Event not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        delete: {
          tags: ['RSVP'],
          summary: 'Remove RSVP',
          description:
            'Authenticated endpoint to delete current user RSVP and decrement currentAttendees if GOING.',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            200: {
              description: 'RSVP removed successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'RSVP removed successfully' },
                      data: {
                        type: 'object',
                        properties: {
                          event: { $ref: '#/components/schemas/Event' },
                          removedStatus: { $ref: '#/components/schemas/RsvpStatus' },
                        },
                      },
                    },
                  },
                },
              },
            },
            401: {
              description: 'Authentication required',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            404: {
              description: 'Event or RSVP not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/events/{id}/rsvps/me': {
        get: {
          tags: ['RSVP'],
          summary: 'Get current user RSVP status',
          description:
            'Authenticated endpoint returning whether the requesting user has RSVPed and their status.',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          ],
          responses: {
            200: {
              description: 'User RSVP record',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: {
                          rsvp: { $ref: '#/components/schemas/Rsvp' },
                          hasRsvp: { type: 'boolean', example: true },
                        },
                      },
                    },
                  },
                },
              },
            },
            401: {
              description: 'Authentication required',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
    },
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);
