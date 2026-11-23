import { ResilientHttpClient } from '@hoppy/shared';
import { AxiosInstance } from 'axios';

import { UserClientService } from '../../src/services/user-client.service';

describe('UserClientService', () => {
  describe('Legacy AxiosInstance compatibility', () => {
    it('distinguishes an absent organizer from successful validation', async () => {
      const absentClient = {
        get: jest.fn().mockRejectedValue({
          isAxiosError: true,
          response: { status: 404 },
        }),
      } as unknown as AxiosInstance;
      await expect(new UserClientService(absentClient).validateUser('missing')).resolves.toEqual({
        status: 'absent',
        valid: false,
      });
    });

    it('distinguishes timeout/unavailability', async () => {
      const unavailableClient = {
        get: jest.fn().mockRejectedValue({ code: 'ECONNABORTED' }),
      } as unknown as AxiosInstance;
      await expect(new UserClientService(unavailableClient).validateUser('user')).rejects.toThrow(
        'User validation service unavailable',
      );
    });
  });

  describe('ResilientHttpClient integration', () => {
    it('returns valid: true when user is successfully validated', async () => {
      const mockResilientClient = {
        request: jest.fn().mockResolvedValue({ valid: true }),
      } as unknown as ResilientHttpClient;

      const service = new UserClientService(mockResilientClient);
      const result = await service.validateUser('valid-user-id');
      expect(result).toEqual({ status: 'valid', valid: true });
      expect(await service.validateUserExists('valid-user-id')).toBe(true);
    });

    it('returns absent: false when 404 is returned', async () => {
      const mockResilientClient = {
        request: jest.fn().mockRejectedValue({
          isAxiosError: true,
          response: { status: 404 },
        }),
      } as unknown as ResilientHttpClient;

      const service = new UserClientService(mockResilientClient);
      const result = await service.validateUser('not-found-id');
      expect(result).toEqual({ status: 'absent', valid: false });
      expect(await service.validateUserExists('not-found-id')).toBe(false);
    });

    it('throws credential error when 401/403 is received', async () => {
      const mockResilientClient = {
        request: jest.fn().mockRejectedValue({
          isAxiosError: true,
          response: { status: 401 },
        }),
      } as unknown as ResilientHttpClient;

      const service = new UserClientService(mockResilientClient);
      await expect(service.validateUser('user-id')).rejects.toThrow(
        'User validation service rejected the internal credential',
      );
    });

    it('returns typed fallback { status: "unavailable", valid: false } when circuit breaker fallback is invoked', async () => {
      const mockResilientClient = {
        request: jest.fn().mockResolvedValue({ status: 'unavailable', valid: false }),
      } as unknown as ResilientHttpClient;

      const service = new UserClientService(mockResilientClient);
      const result = await service.validateUser('degraded-user-id');
      expect(result).toEqual({ status: 'unavailable', valid: false });
      expect(await service.validateUserExists('degraded-user-id')).toBe(false);
    });

    it('instantiates default ResilientHttpClient with circuit breaker when constructed without arguments', () => {
      const service = new UserClientService();
      const resilientClient = service.getResilientClient();
      expect(resilientClient).toBeDefined();
      expect(resilientClient?.serviceName).toBe('event-service');
      expect(resilientClient?.operationName).toBe('validate-user');
      expect(resilientClient?.getState()).toBe('CLOSED');
      resilientClient?.shutdown();
    });
  });
});
