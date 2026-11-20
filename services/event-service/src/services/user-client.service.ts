import axios, { AxiosInstance } from 'axios';

import { config } from '../config';

export type UserValidationResult =
  | { status: 'valid'; valid: true }
  | { status: 'absent'; valid: false }
  | { status: 'unavailable'; valid: false };

export class UserClientService {
  private client: AxiosInstance;

  constructor(client?: AxiosInstance) {
    this.client =
      client ??
      axios.create({
        baseURL: config.userServiceInternalUrl,
        timeout: config.internalTimeoutMs,
        headers: {
          'x-internal-service-key': config.internalServiceKey,
        },
      });
  }

  async validateUser(userId: string): Promise<UserValidationResult> {
    try {
      const response = await this.client.get(
        `/internal/users/${encodeURIComponent(userId)}/validate`,
      );
      if (response.status === 200 && response.data?.valid === true) {
        return { status: 'valid', valid: true };
      }
      return { status: 'absent', valid: false };
    } catch (error: unknown) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (status === 404) {
        return { status: 'absent', valid: false };
      }
      if (status === 401 || status === 403) {
        throw new Error('User validation service rejected the internal credential');
      }
      throw new Error('User validation service unavailable');
    }
  }

  async validateUserExists(userId: string): Promise<boolean> {
    const result = await this.validateUser(userId);
    return result.valid;
  }
}
