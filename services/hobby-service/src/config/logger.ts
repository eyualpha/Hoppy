import winston from 'winston';

import { config } from './index';

export const logger = winston.createLogger({
  level: config.env === 'development' ? 'debug' : 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    config.env === 'development' ? winston.format.simple() : winston.format.json(),
  ),
  defaultMeta: { service: 'hobby-service' },
  transports: [new winston.transports.Console()],
});
