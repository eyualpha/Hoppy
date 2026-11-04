import { connectDatabase, disconnectDatabase, prisma } from '../../src/config/database';
import { logger } from '../../src/config/logger';

jest.mock('../../src/config/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  },
}));

describe('Database Connection Lifecycle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('connectDatabase', () => {
    it('should successfully connect to database', async () => {
      const connectSpy = jest.spyOn(prisma, '$connect').mockResolvedValueOnce(undefined);

      await connectDatabase();

      expect(connectSpy).toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith('Connected to PostgreSQL database via Prisma');
    });

    it('should log and rethrow error when database connection fails', async () => {
      const connectionError = new Error('Connection refused');
      jest.spyOn(prisma, '$connect').mockRejectedValueOnce(connectionError);

      await expect(connectDatabase()).rejects.toThrow('Connection refused');
      expect(logger.error).toHaveBeenCalledWith('Failed to connect to PostgreSQL database', {
        error: 'Connection refused',
      });
    });
  });

  describe('disconnectDatabase', () => {
    it('should successfully disconnect from database', async () => {
      const disconnectSpy = jest.spyOn(prisma, '$disconnect').mockResolvedValueOnce(undefined);

      await disconnectDatabase();

      expect(disconnectSpy).toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith('Disconnected from PostgreSQL database');
    });

    it('should log warning when disconnect fails without throwing', async () => {
      const disconnectError = new Error('Disconnect failure');
      jest.spyOn(prisma, '$disconnect').mockRejectedValueOnce(disconnectError);

      await expect(disconnectDatabase()).resolves.toBeUndefined();
      expect(logger.warn).toHaveBeenCalledWith('Error disconnecting from PostgreSQL database', {
        error: 'Disconnect failure',
      });
    });
  });
});

