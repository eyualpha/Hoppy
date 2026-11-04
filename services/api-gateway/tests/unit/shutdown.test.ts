import { logger } from '../../src/config/logger';
import { ClosableServer, handleGatewayShutdown } from '../../src/utils/shutdown';

jest.mock('../../src/config/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  },
}));

describe('handleGatewayShutdown', () => {
  let mockServer: ClosableServer;
  let closeRedisMock: jest.Mock;
  let exitMock: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockServer = {
      close: jest.fn((callback) => callback()),
    };
    closeRedisMock = jest.fn().mockResolvedValue(undefined);
    exitMock = jest.fn();
  });

  it('should close HTTP server and disconnect Redis cleanly with exit code 0', async () => {
    await handleGatewayShutdown(
      'SIGTERM',
      mockServer,
      {
        closeRedis: closeRedisMock,
      },
      exitMock,
    );

    expect(logger.info).toHaveBeenCalledWith(
      'Received SIGTERM. Shutting down API Gateway gracefully...',
    );
    expect(mockServer.close).toHaveBeenCalled();
    expect(closeRedisMock).toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith('API Gateway server closed gracefully');
    expect(exitMock).toHaveBeenCalledWith(0);
  });

  it('should exit with code 1 if Redis cleanup fails', async () => {
    closeRedisMock.mockRejectedValueOnce(new Error('Redis disconnect timeout'));

    await handleGatewayShutdown(
      'SIGINT',
      mockServer,
      {
        closeRedis: closeRedisMock,
      },
      exitMock,
    );

    expect(mockServer.close).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith('Error during API Gateway graceful shutdown', {
      error: 'Redis disconnect timeout',
    });
    expect(exitMock).toHaveBeenCalledWith(1);
  });
});
