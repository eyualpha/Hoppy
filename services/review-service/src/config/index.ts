import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  env: string;
  port: number;
  mongoUri: string;
  rabbitUrl: string;
  jwtAccessSecret: string;
}

export const config: AppConfig = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4006', 10),
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/hoppy_reviews',
  rabbitUrl: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'your-super-secret-access-key-change-in-production',
};
