import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Hoppy Review Service API',
      version: '1.0.0',
      description:
        'Ratings, reviews, and eventual consistency aggregation for events and hobbies in the Hoppy platform.',
    },
    servers: [
      {
        url: '/',
        description: 'Gateway Proxy Base',
      },
      {
        url: 'http://localhost:4006',
        description: 'Direct Review Service instance',
      },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Pass the Bearer JWT token issued by User Service',
        },
      },
      schemas: {
        Review: {
          type: 'object',
          properties: {
            _id: { type: 'string', example: '6651a2f3b9c0d1234567890a' },
            userId: { type: 'string', example: 'd290f1ee-6c54-4b01-90e6-d701748f0851' },
            targetId: { type: 'string', example: 'c390f2ee-1a54-4c02-80e6-d701748f0899' },
            targetType: { type: 'string', enum: ['EVENT', 'HOBBY'], example: 'EVENT' },
            rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
            title: { type: 'string', example: 'Incredible energy and community!' },
            comment: {
              type: 'string',
              example: 'Had a fantastic time climbing with everyone.',
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        RatingDistribution: {
          type: 'object',
          properties: {
            '1': { type: 'integer', example: 0 },
            '2': { type: 'integer', example: 1 },
            '3': { type: 'integer', example: 2 },
            '4': { type: 'integer', example: 5 },
            '5': { type: 'integer', example: 12 },
          },
        },
        ReviewStats: {
          type: 'object',
          properties: {
            targetId: { type: 'string', example: 'c390f2ee-1a54-4c02-80e6-d701748f0899' },
            targetType: { type: 'string', enum: ['EVENT', 'HOBBY'], nullable: true },
            mean: { type: 'number', format: 'float', example: 4.4 },
            totalCount: { type: 'integer', example: 20 },
            distribution: { $ref: '#/components/schemas/RatingDistribution' },
          },
        },
        CreateReviewRequest: {
          type: 'object',
          required: ['targetId', 'targetType', 'rating', 'comment'],
          properties: {
            targetId: {
              type: 'string',
              description: 'UUID for EVENT or ObjectId/slug for HOBBY',
              example: 'c390f2ee-1a54-4c02-80e6-d701748f0899',
            },
            targetType: {
              type: 'string',
              enum: ['EVENT', 'HOBBY'],
              example: 'EVENT',
            },
            rating: {
              type: 'integer',
              minimum: 1,
              maximum: 5,
              example: 5,
            },
            title: {
              type: 'string',
              maxLength: 120,
              example: 'Incredible experience!',
            },
            comment: {
              type: 'string',
              minLength: 1,
              maxLength: 2000,
              example: 'Great instructors, friendly people, and high quality facilities.',
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Error description' },
            code: { type: 'string', example: 'REVIEW_ERROR' },
          },
        },
      },
    },
    paths: {
      '/health': {
        get: {
          summary: 'Health probe',
          tags: ['Health'],
          responses: {
            '200': {
              description: 'Service is healthy',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string', example: 'healthy' },
                      service: { type: 'string', example: 'review-service' },
                      database: { type: 'string', example: 'connected' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/reviews': {
        post: {
          summary: 'Submit a rating and review for an event or hobby',
          tags: ['Reviews'],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateReviewRequest' },
              },
            },
          },
          responses: {
            '201': {
              description: 'Review submitted successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Review submitted successfully' },
                      data: { $ref: '#/components/schemas/Review' },
                      stats: { $ref: '#/components/schemas/ReviewStats' },
                    },
                  },
                },
              },
            },
            '400': {
              description: 'Validation failed',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '401': {
              description: 'Authentication required',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            '409': {
              description: 'User has already reviewed this target',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
        get: {
          summary: 'List and filter reviews with pagination',
          tags: ['Reviews'],
          parameters: [
            {
              name: 'targetId',
              in: 'query',
              required: false,
              schema: { type: 'string' },
              description: 'Filter reviews by target ID',
            },
            {
              name: 'targetType',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['EVENT', 'HOBBY'] },
              description: 'Filter reviews by target type',
            },
            {
              name: 'userId',
              in: 'query',
              required: false,
              schema: { type: 'string' },
              description: 'Filter reviews by author user ID',
            },
            {
              name: 'page',
              in: 'query',
              required: false,
              schema: { type: 'integer', default: 1 },
              description: 'Page number',
            },
            {
              name: 'limit',
              in: 'query',
              required: false,
              schema: { type: 'integer', default: 20 },
              description: 'Items per page',
            },
          ],
          responses: {
            '200': {
              description: 'Paginated reviews',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/Review' },
                      },
                      pagination: {
                        type: 'object',
                        properties: {
                          page: { type: 'integer', example: 1 },
                          limit: { type: 'integer', example: 20 },
                          total: { type: 'integer', example: 42 },
                          totalPages: { type: 'integer', example: 3 },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/reviews/stats': {
        get: {
          summary: 'Retrieve aggregate rating statistics (mean, count, distribution)',
          tags: ['Statistics'],
          parameters: [
            {
              name: 'targetId',
              in: 'query',
              required: true,
              schema: { type: 'string' },
              description: 'Target entity identifier',
            },
            {
              name: 'targetType',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['EVENT', 'HOBBY'] },
              description: 'Target entity type',
            },
          ],
          responses: {
            '200': {
              description: 'Statistical aggregation result',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: { $ref: '#/components/schemas/ReviewStats' },
                    },
                  },
                },
              },
            },
            '400': {
              description: 'Missing targetId query parameter',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
          },
        },
      },
      '/api/reviews/{targetId}/stats': {
        get: {
          summary: 'Retrieve aggregate rating statistics by target ID path parameter',
          tags: ['Statistics'],
          parameters: [
            {
              name: 'targetId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
              description: 'Target entity identifier',
            },
            {
              name: 'targetType',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['EVENT', 'HOBBY'] },
              description: 'Target entity type',
            },
          ],
          responses: {
            '200': {
              description: 'Statistical aggregation result',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: { $ref: '#/components/schemas/ReviewStats' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/reviews/{id}': {
        get: {
          summary: 'Retrieve a single review by ID',
          tags: ['Reviews'],
          parameters: [
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'string' },
              description: 'Review ID',
            },
          ],
          responses: {
            '200': {
              description: 'Review details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: { $ref: '#/components/schemas/Review' },
                    },
                  },
                },
              },
            },
            '404': {
              description: 'Review not found',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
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
