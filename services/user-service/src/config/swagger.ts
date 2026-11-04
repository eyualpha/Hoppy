import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Hoppy User Service API',
      version: '1.0.0',
      description: 'User authentication and profile management for the Hoppy platform',
      contact: {
        name: 'Hoppy Team',
      },
    },
    servers: [
      {
        url: 'http://localhost:4001',
        description: 'Development server (direct)',
      },
      {
        url: 'http://localhost:3000',
        description: 'Development server (via gateway)',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        User: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string', format: 'email' },
            username: { type: 'string' },
            firstName: { type: 'string', nullable: true },
            lastName: { type: 'string', nullable: true },
            bio: { type: 'string', nullable: true },
            avatarUrl: { type: 'string', format: 'uri', nullable: true },
            interests: { type: 'array', items: { type: 'string' } },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        RegisterRequest: {
          type: 'object',
          required: ['email', 'password', 'username'],
          properties: {
            email: { type: 'string', format: 'email', example: 'alice@example.com' },
            password: {
              type: 'string',
              minLength: 8,
              example: 'SecureP@ss1',
            },
            username: { type: 'string', minLength: 3, example: 'alice_wonder' },
            firstName: { type: 'string', example: 'Alice', nullable: true },
            lastName: { type: 'string', example: 'Johnson', nullable: true },
            bio: { type: 'string', example: 'Love hiking and cooking', nullable: true },
            avatarUrl: {
              type: 'string',
              format: 'uri',
              example: 'https://example.com/avatar.jpg',
              nullable: true,
            },
            interests: {
              type: 'array',
              items: { type: 'string' },
              example: ['hiking', 'cooking', 'photography'],
            },
          },
        },
        LoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'alice@example.com' },
            password: { type: 'string', example: 'SecureP@ss1' },
          },
        },
        UpdateProfileRequest: {
          type: 'object',
          properties: {
            username: { type: 'string', minLength: 3, maxLength: 30, example: 'alice_wonder' },
            firstName: { type: 'string', maxLength: 50, example: 'Alice', nullable: true },
            lastName: { type: 'string', maxLength: 50, example: 'Johnson', nullable: true },
            bio: {
              type: 'string',
              maxLength: 500,
              example: 'Love hiking and cooking',
              nullable: true,
            },
            avatarUrl: {
              type: 'string',
              format: 'uri',
              example: 'https://example.com/avatar.jpg',
              nullable: true,
            },
            interests: {
              type: 'array',
              items: { type: 'string' },
              example: ['hiking', 'cooking'],
            },
          },
        },
        ProfileResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            data: {
              type: 'object',
              properties: {
                user: { $ref: '#/components/schemas/User' },
              },
            },
          },
        },
        AuthResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string' },
            data: {
              type: 'object',
              properties: {
                user: { $ref: '#/components/schemas/User' },
                accessToken: { type: 'string' },
                refreshToken: { type: 'string' },
              },
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string' },
            errors: { type: 'object' },
          },
        },
      },
    },
  },
  apis: ['./src/routes/*.ts', './dist/routes/*.js'],
};

export const swaggerSpec = swaggerJsdoc(options);
