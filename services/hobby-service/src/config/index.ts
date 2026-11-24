import dotenv from 'dotenv';

dotenv.config();

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number.parseInt(process.env.PORT || '4002', 10),
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/hoppy_hobbies',
  internalServiceKey:
    process.env.INTERNAL_SERVICE_KEY ||
    (process.env.NODE_ENV === 'test' ? 'test-internal-secret-key-change-in-production' : undefined),
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
} as const;
