import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Hoppy Notification Service API',
      version: '1.0.0',
      description:
        'In-app notification inbox, read-state management, and transactional messaging for the Hoppy platform',
      contact: {
        name: 'Hoppy Platform Engineering Team',
      },
    },
    servers: [
      {
        url: 'http://localhost:4004',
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
        NotificationType: {
          type: 'string',
          enum: ['EVENT_REMINDER', 'EVENT_CANCELLED', 'NEW_RECOMMENDATION', 'WELCOME'],
          example: 'WELCOME',
        },
        Notification: {
          type: 'object',
          properties: {
            _id: { type: 'string', example: '654321098765432109876543' },
            userId: { type: 'string', example: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d' },
            type: { $ref: '#/components/schemas/NotificationType' },
            title: { type: 'string', example: 'Welcome to Hoppy! 🐇' },
            message: {
              type: 'string',
              example: 'Explore hobbies matching your interests: pottery, gardening',
            },
            isRead: { type: 'boolean', example: false },
            metadata: {
              type: 'object',
              additionalProperties: true,
              example: { eventId: '123e4567-e89b-12d3-a456-426614174000' },
            },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Pagination: {
          type: 'object',
          properties: {
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 20 },
            total: { type: 'integer', example: 45 },
            pages: { type: 'integer', example: 3 },
          },
        },
        NotificationListResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: {
              type: 'object',
              properties: {
                notifications: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Notification' },
                },
                unreadCount: { type: 'integer', example: 4 },
                pagination: { $ref: '#/components/schemas/Pagination' },
              },
            },
          },
        },
        NotificationUpdateResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string', example: 'Notification marked as read' },
            data: {
              type: 'object',
              properties: {
                notification: { $ref: '#/components/schemas/Notification' },
              },
            },
          },
        },
        NotificationBatchUpdateResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string', example: 'All notifications marked as read' },
            data: {
              type: 'object',
              properties: {
                modifiedCount: { type: 'integer', example: 5 },
              },
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Authentication required' },
            code: { type: 'string', example: 'UNAUTHENTICATED' },
          },
        },
      },
    },
    paths: {
      '/api/notifications': {
        get: {
          tags: ['Notifications'],
          summary: "Retrieve authenticated user's paginated notifications (REQ-NOTIF-003)",
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            {
              name: 'page',
              in: 'query',
              description: 'Page number (default 1)',
              schema: { type: 'integer', minimum: 1, default: 1 },
            },
            {
              name: 'limit',
              in: 'query',
              description: 'Items per page (default 20, max 100)',
              schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
            },
            {
              name: 'isRead',
              in: 'query',
              description: 'Optional filter for read status (true or false)',
              schema: { type: 'boolean' },
            },
          ],
          responses: {
            200: {
              description: 'Paginated notifications list with unread counter',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/NotificationListResponse' },
                },
              },
            },
            401: {
              description: 'Authentication required or invalid token',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            500: {
              description: 'Internal server error',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/notifications/{id}/read': {
        patch: {
          tags: ['Notifications'],
          summary: 'Mark an individual owned notification as read',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              description: 'MongoDB Notification ObjectId',
              schema: { type: 'string', example: '654321098765432109876543' },
            },
          ],
          responses: {
            200: {
              description: 'Notification marked as read successfully',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/NotificationUpdateResponse' },
                },
              },
            },
            400: {
              description: 'Invalid notification ID format',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            401: {
              description: 'Authentication required or invalid token',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            403: {
              description: "Forbidden: Cannot access or mutate another user's notification",
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            404: {
              description: 'Notification not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            500: {
              description: 'Internal server error',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/notifications/read-all': {
        patch: {
          tags: ['Notifications'],
          summary: 'Batch mark all unread notifications as read for the authenticated user',
          security: [{ bearerAuth: [] }, { gatewayUserId: [] }],
          responses: {
            200: {
              description: 'All unread notifications marked as read',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/NotificationBatchUpdateResponse' },
                },
              },
            },
            401: {
              description: 'Authentication required or invalid token',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            500: {
              description: 'Internal server error',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/internal/replay-dlq': {
        post: {
          tags: ['Operations'],
          summary: 'Drain and replay poison messages from DLQ to target queue',
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    fromQueue: { type: 'string', example: 'dead_letter_q' },
                    targetQueue: { type: 'string', example: 'notification_events_q' },
                    maxMessages: { type: 'integer', example: 100 },
                  },
                },
              },
            },
          },
          responses: {
            200: {
              description: 'Replay operation completed',
            },
            500: {
              description: 'Replay failure',
            },
          },
        },
      },
      '/health': {
        get: {
          tags: ['Observability'],
          summary: 'Notification Service health check probe',
          responses: {
            200: {
              description: 'Service is healthy',
            },
          },
        },
      },
    },
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);
