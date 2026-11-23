import dotenv from 'dotenv';

dotenv.config();

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

export interface AppConfig {
  env: string;
  port: number;
  mongoUri: string;
  rabbitUrl: string;
  eventServiceUrl: string;
  jwtAccessSecret: string;
  smtp: SmtpConfig;
}

export const config: AppConfig = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4004', 10),
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/hoppy_notifications',
  rabbitUrl: process.env.RABBITMQ_URL || 'amqp://localhost:5672',
  eventServiceUrl: process.env.EVENT_SERVICE_URL || 'http://localhost:4003',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'your-super-secret-access-key-change-in-production',
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.ethereal.email',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true' || process.env.SMTP_PORT === '465',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.EMAIL_FROM || 'notifications@hoppy.local',
  },
};
