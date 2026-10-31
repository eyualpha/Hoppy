import dotenv from 'dotenv';

dotenv.config();

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),

  jwt: {
    accessSecret:
      process.env.JWT_ACCESS_SECRET || 'your-super-secret-access-key-change-in-production',
  },

  services: {
    userService: process.env.USER_SERVICE_URL || 'http://localhost:4001',
    hobbyService: process.env.HOBBY_SERVICE_URL || 'http://localhost:4002',
    eventService: process.env.EVENT_SERVICE_URL || 'http://localhost:4003',
    notificationService: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4004',
    matchingService: process.env.MATCHING_SERVICE_URL || 'http://localhost:4005',
    reviewService: process.env.REVIEW_SERVICE_URL || 'http://localhost:4006',
  },

  cors: {
    origin: process.env.CORS_ORIGIN || '*',
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },
} as const;
