import { AxiosInstance } from 'axios';

import { UserClientService } from '../../src/services/user-client.service';

describe('UserClientService', () => {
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
