import { getActiveTraceContext, getRequestContext, ResilientHttpClient } from '@hoppy/shared';
import axios, { AxiosError, AxiosInstance } from 'axios';

import { config } from '../config';

export type UserValidationResult =
  | { status: 'valid'; valid: true }
  | { status: 'absent'; valid: false }
  | { status: 'unavailable'; valid: false };

export class UserClientService {
  private client?: AxiosInstance;
  private resilientClient?: ResilientHttpClient;

  constructor(clientOrResilient?: AxiosInstance | ResilientHttpClient) {
    if (clientOrResilient instanceof ResilientHttpClient) {
      this.resilientClient = clientOrResilient;
    } else if (
      clientOrResilient &&
      typeof (clientOrResilient as unknown as ResilientHttpClient).request === 'function' &&
      !('interceptors' in clientOrResilient) &&
      !('defaults' in clientOrResilient)
    ) {
      this.resilientClient = clientOrResilient as unknown as ResilientHttpClient;
    } else if (clientOrResilient) {
      this.client = clientOrResilient as AxiosInstance;
    } else {
      this.resilientClient = new ResilientHttpClient(
        {
          serviceName: 'event-service',
          operationName: 'validate-user',
          baseURL: config.userServiceInternalUrl,
          timeout: config.internalTimeoutMs,
          errorFilter: (err: unknown) => {
            const status = (err as AxiosError)?.response?.status;
            // 4xx terminal client errors (like 404 organizer not found or 401/403 invalid key)
            // should not trip the circuit breaker
            return Boolean(status && status >= 400 && status < 500);
          },
        },
        (_err: Error): UserValidationResult => ({
          status: 'unavailable',
          valid: false,
        }),
      );
    }
  }

  async validateUser(userId: string): Promise<UserValidationResult> {
    if (this.resilientClient) {
      try {
        const response = await this.resilientClient.request<
          UserValidationResult | { valid?: boolean }
        >({
          method: 'GET',
          url: `/internal/users/${encodeURIComponent(userId)}/validate`,
          headers: {
            'x-internal-service-key': config.internalServiceKey,
          },
        });

        // If fallback executed, it returns { status: 'unavailable', valid: false }
        if (
          response &&
          typeof response === 'object' &&
          'status' in response &&
          response.status === 'unavailable'
        ) {
          return response as UserValidationResult;
        }

        if (
          response &&
          typeof response === 'object' &&
          'valid' in response &&
          response.valid === true
        ) {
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
        return { status: 'unavailable', valid: false };
      }
    }

    try {
      const reqCtx = getRequestContext();
      const otelCtx = getActiveTraceContext();
      const traceparent = otelCtx.traceparent || reqCtx?.traceparent;
      const headers: Record<string, string> = {};
      if (config.internalServiceKey) {
        headers['x-internal-service-key'] = config.internalServiceKey;
      }
      if (traceparent) headers['traceparent'] = traceparent;
      if (reqCtx?.correlationId) headers['x-correlation-id'] = reqCtx.correlationId;
      if (reqCtx?.requestId) headers['x-request-id'] = reqCtx.requestId;

      const response = await this.client!.get(
        `/internal/users/${encodeURIComponent(userId)}/validate`,
        { headers },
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

  public getResilientClient(): ResilientHttpClient | undefined {
    return this.resilientClient;
  }
}
