import { DOMAIN_EVENT_FIXTURES } from '@hoppy/shared';

import { OutboxDispatcher } from '../../src/events/outbox-dispatcher';
import { UserRepository } from '../../src/repositories/user.repository';

jest.mock('../../src/config/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

describe('OutboxDispatcher', () => {
  const event = DOMAIN_EVENT_FIXTURES[0];
  const pendingEvent = {
    eventId: event.eventId,
    eventType: event.eventType,
    payload: event,
  };

  it('keeps a database-committed event pending when RabbitMQ publishing fails', async () => {
    const repository = {
      findPendingOutboxEvents: jest.fn().mockResolvedValue([pendingEvent]),
      markOutboxEventPublished: jest.fn(),
    } as unknown as UserRepository;
    const publisher = {
      publish: jest.fn().mockRejectedValue(new Error('broker unavailable')),
    };
    const dispatcher = new OutboxDispatcher(repository, publisher);

    await dispatcher.dispatchPendingEvents();

    expect(publisher.publish).toHaveBeenCalledWith(event);
    expect(repository.markOutboxEventPublished).not.toHaveBeenCalled();
  });

  it('marks an event published only after RabbitMQ confirms delivery', async () => {
    const repository = {
      findPendingOutboxEvents: jest.fn().mockResolvedValue([pendingEvent]),
      markOutboxEventPublished: jest.fn().mockResolvedValue(undefined),
    } as unknown as UserRepository;
    const publisher = { publish: jest.fn().mockResolvedValue(undefined) };
    const dispatcher = new OutboxDispatcher(repository, publisher);

    await dispatcher.dispatchPendingEvents();

    expect(publisher.publish).toHaveBeenCalledWith(event);
    expect(repository.markOutboxEventPublished).toHaveBeenCalledWith(
      event.eventId,
      expect.any(Date),
    );
  });
});
