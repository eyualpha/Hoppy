import http from 'http';

import { RabbitMQEventPublisher } from '@hoppy/shared';

import app from './app';
import { config } from './config';
import { connectDatabase, prisma } from './config/database';
import { logger } from './config/logger';
import { EventOutboxDispatcher } from './events/outbox-dispatcher';
import { EventRepository } from './repositories/event.repository';

const port = parseInt(process.env.PORT || '4003', 10);
const server = http.createServer(app);

if (process.env.NODE_ENV !== 'test') {
  void (async () => {
    await connectDatabase();
    const publisher = new RabbitMQEventPublisher(logger);
    publisher.connect(config.rabbitmqUrl).catch((error: Error) => {
      logger.warn('Initial RabbitMQ connection failed; outbox will retry', {
        error: error.message,
      });
    });
    const dispatcher = new EventOutboxDispatcher(new EventRepository(prisma), publisher);
    dispatcher.start();

    server.listen(port, () => logger.info(`Event Service running on port ${port}`));
  })().catch((error) => {
    logger.error('Failed to start Event Service', { error });
    process.exit(1);
  });
}

export { app };
export default app;
