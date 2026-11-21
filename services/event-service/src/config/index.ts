import dotenv from 'dotenv';

dotenv.config();

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number.parseInt(process.env.PORT || '4003', 10),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://hoppy_user:hoppy_secret_password@localhost:5432/hoppy_events?schema=public',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || 'default-access-secret',
  userServiceInternalUrl:
    process.env.USER_SERVICE_INTERNAL_URL ||
    process.env.USER_SERVICE_URL ||
    'http://localhost:4001',
  internalServiceKey: process.env.INTERNAL_SERVICE_KEY,
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
  internalTimeoutMs: Number.parseInt(process.env.INTERNAL_HTTP_TIMEOUT_MS || '3000', 10),
} as const;
