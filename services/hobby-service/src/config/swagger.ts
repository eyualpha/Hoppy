import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Hoppy Hobby Service API',
      version: '1.0.0',
      description:
        'Hierarchical taxonomy, hobby catalog discovery, full-text search, and tagging for the Hoppy platform',
      contact: {
        name: 'Hoppy Platform Engineering Team',
      },
    },
    servers: [
      {
        url: 'http://localhost:4002',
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
          description: 'Authenticated user token',
        },
        internalServiceKey: {
          type: 'apiKey',
          in: 'header',
          name: 'x-internal-service-key',
          description: 'Shared service secret required for catalog mutation operations',
        },
      },
      schemas: {
        Difficulty: {
          type: 'string',
          enum: ['beginner', 'intermediate', 'advanced'],
          example: 'intermediate',
        },
        Hobby: {
          type: 'object',
          properties: {
            id: { type: 'string', example: '507f1f77bcf86cd799439011' },
            name: { type: 'string', example: 'Bouldering' },
            slug: { type: 'string', example: 'bouldering' },
            description: {
              type: 'string',
              example: 'Indoor and outdoor climbing on low rock formations.',
            },
            category: { type: 'string', example: '507f1f77bcf86cd799439010' },
            tags: {
              type: 'array',
              items: { type: 'string' },
              example: ['climbing', 'fitness', 'grip'],
            },
            difficulty: { $ref: '#/components/schemas/Difficulty' },
            popularity: { type: 'number', example: 78 },
            isDeleted: { type: 'boolean', example: false },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        Category: {
          type: 'object',
          properties: {
            id: { type: 'string', example: '507f1f77bcf86cd799439010' },
            name: { type: 'string', example: 'Outdoor Sports' },
            slug: { type: 'string', example: 'outdoor-sports' },
            description: { type: 'string', example: 'Activities performed in outdoor settings' },
            parent: { type: 'string', nullable: true, example: null },
            isDeleted: { type: 'boolean', example: false },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        CreateHobbyRequest: {
          type: 'object',
          required: ['name', 'description', 'category'],
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100, example: 'Bouldering' },
            description: {
              type: 'string',
              minLength: 10,
              maxLength: 2000,
              example: 'Climbing on short rock walls without ropes.',
            },
            category: { type: 'string', example: '507f1f77bcf86cd799439010' },
            tags: { type: 'array', items: { type: 'string' }, example: ['climbing', 'sports'] },
            difficulty: { $ref: '#/components/schemas/Difficulty' },
          },
        },
        UpdateHobbyRequest: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100 },
            description: { type: 'string', minLength: 10, maxLength: 2000 },
            category: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
            difficulty: { $ref: '#/components/schemas/Difficulty' },
          },
        },
        CreateCategoryRequest: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100, example: 'Climbing' },
            description: {
              type: 'string',
              maxLength: 1000,
              example: 'Rock and indoor climbing disciplines',
            },
            parent: { type: 'string', nullable: true, example: '507f1f77bcf86cd799439010' },
          },
        },
        UpdateCategoryRequest: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100 },
            description: { type: 'string', maxLength: 1000 },
            parent: { type: 'string', nullable: true },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Route not found' },
            code: { type: 'string', example: 'NOT_FOUND' },
          },
        },
      },
    },
    paths: {
      '/api/hobbies': {
        get: {
          tags: ['Hobbies'],
          summary: 'List and filter hobbies',
          description:
            'Guest browse endpoint returning active hobbies with category, difficulty, search, and tag filters.',
          parameters: [
            {
              name: 'category',
              in: 'query',
              schema: { type: 'string' },
              description: 'Filter by category ID',
            },
            {
              name: 'difficulty',
              in: 'query',
              schema: { $ref: '#/components/schemas/Difficulty' },
              description: 'Filter by difficulty',
            },
            {
              name: 'q',
              in: 'query',
              schema: { type: 'string' },
              description: 'Full-text search query across name, description, tags',
            },
            { name: 'tag', in: 'query', schema: { type: 'string' }, description: 'Filter by tag' },
          ],
          responses: {
            200: {
              description: 'List of matching hobbies',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: {
                          hobbies: { type: 'array', items: { $ref: '#/components/schemas/Hobby' } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        post: {
          tags: ['Hobbies'],
          summary: 'Create a new hobby',
          description: 'Protected mutation endpoint requiring internal service credentials.',
          security: [{ internalServiceKey: [] }, { bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreateHobbyRequest' } },
            },
          },
          responses: {
            201: {
              description: 'Hobby created successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Hobby created successfully' },
                      data: {
                        type: 'object',
                        properties: { hobby: { $ref: '#/components/schemas/Hobby' } },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: 'Validation error',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            401: {
              description: 'Missing service credentials',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            403: {
              description: 'Invalid service credentials',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
            503: {
              description: 'Catalog mutations unconfigured',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/hobbies/{id}': {
        get: {
          tags: ['Hobbies'],
          summary: 'Get hobby by ID',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: {
              description: 'Hobby details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: { hobby: { $ref: '#/components/schemas/Hobby' } },
                      },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Hobby not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        patch: {
          tags: ['Hobbies'],
          summary: 'Update hobby details',
          security: [{ internalServiceKey: [] }, { bearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/UpdateHobbyRequest' } },
            },
          },
          responses: {
            200: {
              description: 'Hobby updated successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: { hobby: { $ref: '#/components/schemas/Hobby' } },
                      },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Hobby not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        delete: {
          tags: ['Hobbies'],
          summary: 'Soft-delete hobby',
          description:
            'Marks hobby as isDeleted=true rather than physical removal per REQ-HOBBY-004.',
          security: [{ internalServiceKey: [] }, { bearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: {
              description: 'Hobby deleted successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Hobby deleted successfully' },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Hobby not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
      },
      '/api/categories': {
        get: {
          tags: ['Categories'],
          summary: 'List hierarchical category taxonomy',
          description:
            'Guest browse endpoint returning category hierarchy trees per REQ-HOBBY-001.',
          responses: {
            200: {
              description: 'Category tree',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: {
                          categories: {
                            type: 'array',
                            items: { $ref: '#/components/schemas/Category' },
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
        post: {
          tags: ['Categories'],
          summary: 'Create category node',
          security: [{ internalServiceKey: [] }, { bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateCategoryRequest' },
              },
            },
          },
          responses: {
            201: {
              description: 'Category created successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: { category: { $ref: '#/components/schemas/Category' } },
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
          },
        },
      },
      '/api/categories/{id}': {
        get: {
          tags: ['Categories'],
          summary: 'Get category by ID',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: {
              description: 'Category details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: { category: { $ref: '#/components/schemas/Category' } },
                      },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Category not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        patch: {
          tags: ['Categories'],
          summary: 'Update category node',
          security: [{ internalServiceKey: [] }, { bearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/UpdateCategoryRequest' },
              },
            },
          },
          responses: {
            200: {
              description: 'Category updated successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: { category: { $ref: '#/components/schemas/Category' } },
                      },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Category not found',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } },
              },
            },
          },
        },
        delete: {
          tags: ['Categories'],
          summary: 'Soft-delete category node',
          security: [{ internalServiceKey: [] }, { bearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: {
              description: 'Category deleted successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Category deleted successfully' },
                    },
                  },
                },
              },
            },
            404: {
              description: 'Category not found',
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
