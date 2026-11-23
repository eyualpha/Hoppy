import './tracing';

import http from 'http';

import { RabbitMQEventPublisher } from '@hoppy/shared';

import app from './app';
import { config } from './config';
import { connectDatabase, disconnectDatabase, prisma } from './config/database';
import { logger } from './config/logger';
import { EventReviewConsumer } from './consumers/review.consumer';
import { setGlobalEventPublisher } from './events/event.publisher';
import { EventOutboxDispatcher } from './events/outbox-dispatcher';
import { EventRepository } from './repositories/event.repository';
import { shutdownTracing } from './tracing';

const port = parseInt(process.env.PORT || '4003', 10);
const server = http.createServer(app);
const publisher = new RabbitMQEventPublisher(logger);
setGlobalEventPublisher(publisher);
const eventReviewConsumer = new EventReviewConsumer({
  eventRepository: new EventRepository(prisma),
});
let dispatcher: EventOutboxDispatcher | null = null;

if (process.env.NODE_ENV !== 'test') {
  void (async () => {
    await connectDatabase();
    publisher.connect(config.rabbitmqUrl).catch((error: Error) => {
      logger.warn('Initial RabbitMQ publisher connection failed; outbox will retry', {
        error: error.message,
      });
    });
    eventReviewConsumer.connect(config.rabbitmqUrl).catch((error: Error) => {
      logger.warn('Initial RabbitMQ review consumer connection failed; will retry', {
        error: error.message,
      });
    });
    dispatcher = new EventOutboxDispatcher(new EventRepository(prisma), publisher);
    dispatcher.start();

    server.listen(port, () => logger.info(`Event Service running on port ${port}`));
  })().catch((error) => {
    logger.error('Failed to start Event Service', { error });
    process.exit(1);
  });
}

export async function shutdown(): Promise<void> {
  if (dispatcher) {
    await dispatcher.stop();
  }
  await eventReviewConsumer.close();
  await publisher.close();
  await disconnectDatabase();
  await shutdownTracing();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

export { app, eventReviewConsumer };
export default app;
