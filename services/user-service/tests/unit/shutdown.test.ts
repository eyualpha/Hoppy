import { logger } from '../../src/config/logger';
import { ClosableServer, handleGracefulShutdown } from '../../src/utils/shutdown';

jest.mock('../../src/config/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  },
}));

describe('handleGracefulShutdown', () => {
  let mockServer: ClosableServer;
  let closeRabbitMQMock: jest.Mock;
  let disconnectDatabaseMock: jest.Mock;
  let exitMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockServer = {
      close: jest.fn((callback) => callback()),
    };
    closeRabbitMQMock = jest.fn().mockResolvedValue(undefined);
    disconnectDatabaseMock = jest.fn().mockResolvedValue(undefined);
    exitMock = jest.fn();
  });

  it('should close server, cleanup RabbitMQ and PostgreSQL, and exit with code 0 on success', async () => {
    await handleGracefulShutdown(
      'SIGTERM',
      mockServer,
      {
        closeRabbitMQ: closeRabbitMQMock,
        disconnectDatabase: disconnectDatabaseMock,
      },
      exitMock,
    );

    expect(logger.info).toHaveBeenCalledWith('Received SIGTERM. Shutting down gracefully...');
    expect(mockServer.close).toHaveBeenCalled();
    expect(closeRabbitMQMock).toHaveBeenCalled();
    expect(disconnectDatabaseMock).toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith('User Service server closed gracefully');
    expect(exitMock).toHaveBeenCalledWith(0);
  });

  it('should exit with code 1 if a cleanup task fails during shutdown', async () => {
    disconnectDatabaseMock.mockRejectedValueOnce(new Error('DB disconnect failed'));

    await handleGracefulShutdown(
      'SIGINT',
      mockServer,
      {
        closeRabbitMQ: closeRabbitMQMock,
        disconnectDatabase: disconnectDatabaseMock,
      },
      exitMock,
    );

    expect(logger.info).toHaveBeenCalledWith('Received SIGINT. Shutting down gracefully...');
    expect(mockServer.close).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith('Error during graceful shutdown', {
      error: 'DB disconnect failed',
    });
    expect(exitMock).toHaveBeenCalledWith(1);
  });

  it('should still disconnect PostgreSQL if RabbitMQ cleanup fails', async () => {
    closeRabbitMQMock.mockRejectedValueOnce(new Error('RabbitMQ close failed'));

    await handleGracefulShutdown(
      'SIGINT',
      mockServer,
      {
        closeRabbitMQ: closeRabbitMQMock,
        disconnectDatabase: disconnectDatabaseMock,
      },
      exitMock,
    );

    expect(disconnectDatabaseMock).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith('Error during graceful shutdown', {
      error: 'RabbitMQ close failed',
    });
    expect(exitMock).toHaveBeenCalledWith(1);
  });
});
