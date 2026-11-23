import { AxiosError, InternalAxiosRequestConfig } from 'axios';

import {
  calculateRetryDelay,
  createRetryClient,
  hasIdempotencyKey,
  isEligibleForRetry,
  isIdempotentMethod,
} from '../src/utils/http-retry';

describe('HTTP Retry Utility', () => {
  describe('calculateRetryDelay (Phase 4 Backoff Specification)', () => {
    it('calculates 400ms + jitter for attempt 1', () => {
      const delay = calculateRetryDelay(1);
      expect(delay).toBeGreaterThanOrEqual(400);
      expect(delay).toBeLessThanOrEqual(500);
    });

    it('calculates 800ms + jitter for attempt 2', () => {
      const delay = calculateRetryDelay(2);
      expect(delay).toBeGreaterThanOrEqual(800);
      expect(delay).toBeLessThanOrEqual(900);
    });

    it('calculates 1600ms + jitter for attempt 3', () => {
      const delay = calculateRetryDelay(3);
      expect(delay).toBeGreaterThanOrEqual(1600);
      expect(delay).toBeLessThanOrEqual(1700);
    });
  });
  describe('isIdempotentMethod', () => {
    it('recognizes RFC 7231 / RFC 5789 safe and idempotent methods', () => {
      expect(isIdempotentMethod('GET')).toBe(true);
      expect(isIdempotentMethod('get')).toBe(true);
      expect(isIdempotentMethod('HEAD')).toBe(true);
      expect(isIdempotentMethod('OPTIONS')).toBe(true);
      expect(isIdempotentMethod('PUT')).toBe(true);
      expect(isIdempotentMethod('put')).toBe(true);
      expect(isIdempotentMethod('DELETE')).toBe(true);
      expect(isIdempotentMethod('delete')).toBe(true);
    });

    it('rejects unsafe / non-idempotent methods', () => {
      expect(isIdempotentMethod('POST')).toBe(false);
      expect(isIdempotentMethod('post')).toBe(false);
      expect(isIdempotentMethod('PATCH')).toBe(false);
      expect(isIdempotentMethod('patch')).toBe(false);
      expect(isIdempotentMethod(undefined)).toBe(false);
      expect(isIdempotentMethod('')).toBe(false);
    });
  });

  describe('hasIdempotencyKey', () => {
    it('detects Idempotency-Key and X-Idempotency-Key case-insensitively', () => {
      expect(hasIdempotencyKey({ 'idempotency-key': 'abc-123' })).toBe(true);
      expect(hasIdempotencyKey({ 'Idempotency-Key': 'abc-123' })).toBe(true);
      expect(hasIdempotencyKey({ 'x-idempotency-key': 'abc-123' })).toBe(true);
      expect(hasIdempotencyKey({ 'X-Idempotency-Key': 'abc-123' })).toBe(true);
    });

    it('returns false when no idempotency key is present', () => {
      expect(hasIdempotencyKey({ 'content-type': 'application/json' })).toBe(false);
      expect(hasIdempotencyKey(undefined)).toBe(false);
      expect(hasIdempotencyKey({})).toBe(false);
    });
  });

  describe('isEligibleForRetry', () => {
    function makeAxiosError(options: {
      method?: string;
      status?: number;
      headers?: Record<string, string>;
      isCancel?: boolean;
      noResponse?: boolean;
      idempotent?: boolean;
    }): AxiosError {
      const config = {
        method: options.method ?? 'GET',
        headers: options.headers ?? {},
        idempotent: options.idempotent,
      } as unknown as InternalAxiosRequestConfig;

      const error = new Error('Request error') as AxiosError;
      error.config = config;
      error.isAxiosError = true;

      if (options.isCancel) {
        // Axios cancel token or abort
        (error as unknown as { __CANCEL__: boolean }).__CANCEL__ = true;
      }

      if (!options.noResponse && options.status !== undefined) {
        error.response = {
          status: options.status,
          statusText: 'Error',
          headers: {},
          config,
          data: {},
        };
      }

      return error;
    }

    it('returns false for canceled requests', () => {
      const err = makeAxiosError({ method: 'GET', isCancel: true });
      expect(isEligibleForRetry(err)).toBe(false);
    });

    it('returns false if error has no config', () => {
      const err = new Error('No config') as AxiosError;
      expect(isEligibleForRetry(err)).toBe(false);
    });

    describe('Method safety and unsafe writes', () => {
      it('never retries unsafe POST on 503 without idempotency key', () => {
        const err = makeAxiosError({ method: 'POST', status: 503 });
        expect(isEligibleForRetry(err)).toBe(false);
      });

      it('never retries unsafe POST on network error without idempotency key', () => {
        const err = makeAxiosError({ method: 'POST', noResponse: true });
        expect(isEligibleForRetry(err)).toBe(false);
      });

      it('never retries unsafe PATCH without idempotency key', () => {
        const err503 = makeAxiosError({ method: 'PATCH', status: 503 });
        expect(isEligibleForRetry(err503)).toBe(false);
        const errNet = makeAxiosError({ method: 'PATCH', noResponse: true });
        expect(isEligibleForRetry(errNet)).toBe(false);
      });

      it('retries POST when protected with Idempotency-Key on 503 and network errors', () => {
        const err503 = makeAxiosError({
          method: 'POST',
          status: 503,
          headers: { 'Idempotency-Key': 'req-987' },
        });
        expect(isEligibleForRetry(err503)).toBe(true);

        const errNet = makeAxiosError({
          method: 'POST',
          noResponse: true,
          headers: { 'X-Idempotency-Key': 'req-987' },
        });
        expect(isEligibleForRetry(errNet)).toBe(true);
      });

      it('retries POST when config.idempotent is explicitly true', () => {
        const err = makeAxiosError({
          method: 'POST',
          status: 503,
          idempotent: true,
        });
        expect(isEligibleForRetry(err)).toBe(true);
      });

      it('retries POST when allowUnsafeWriteRetries flag is true', () => {
        const err = makeAxiosError({ method: 'POST', status: 503 });
        expect(isEligibleForRetry(err, true)).toBe(true);
      });
    });

    describe('Safe / Idempotent methods and transient errors', () => {
      it('retries GET on network error (no response)', () => {
        const err = makeAxiosError({ method: 'GET', noResponse: true });
        expect(isEligibleForRetry(err)).toBe(true);
      });

      it('retries GET on transient 503, 502, 504, 429, and 500', () => {
        expect(isEligibleForRetry(makeAxiosError({ method: 'GET', status: 503 }))).toBe(true);
        expect(isEligibleForRetry(makeAxiosError({ method: 'GET', status: 502 }))).toBe(true);
        expect(isEligibleForRetry(makeAxiosError({ method: 'GET', status: 504 }))).toBe(true);
        expect(isEligibleForRetry(makeAxiosError({ method: 'GET', status: 429 }))).toBe(true);
        expect(isEligibleForRetry(makeAxiosError({ method: 'GET', status: 500 }))).toBe(true);
      });

      it('retries PUT and DELETE on transient errors', () => {
        expect(isEligibleForRetry(makeAxiosError({ method: 'PUT', status: 503 }))).toBe(true);
        expect(isEligibleForRetry(makeAxiosError({ method: 'DELETE', noResponse: true }))).toBe(
          true,
        );
      });

      it('does NOT retry terminal client errors (400, 401, 403, 404, 409, 422)', () => {
        for (const status of [400, 401, 403, 404, 409, 422]) {
          expect(isEligibleForRetry(makeAxiosError({ method: 'GET', status }))).toBe(false);
        }
      });

      it('does NOT retry 501 Not Implemented', () => {
        expect(isEligibleForRetry(makeAxiosError({ method: 'GET', status: 501 }))).toBe(false);
      });
    });
  });

  describe('createRetryClient Integration', () => {
    it('retries transient failures up to 3 times before succeeding', async () => {
      let attempts = 0;
      const retryLog: number[] = [];

      const client = createRetryClient({
        timeout: 5000,
        retries: 3,
        retryDelay: () => 10,
        onRetry: (retryCount) => {
          retryLog.push(retryCount);
        },
      });

      // Attach custom adapter to simulate server behavior
      client.defaults.adapter = async (config) => {
        attempts++;
        if (attempts < 4) {
          const err = new Error('Service Unavailable') as AxiosError;
          err.response = {
            status: 503,
            statusText: 'Service Unavailable',
            headers: {},
            config,
            data: {},
          };
          err.config = config;
          err.isAxiosError = true;
          throw err;
        }
        return {
          data: { success: true },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      };

      const res = await client.get('/items');
      expect(res.data).toEqual({ success: true });
      expect(attempts).toBe(4); // 1 initial + 3 retries
      expect(retryLog).toEqual([1, 2, 3]);
    });

    it('does NOT retry unsafe POST on 503 without idempotency key', async () => {
      let attempts = 0;
      const client = createRetryClient({ retries: 3, retryDelay: () => 10 });

      client.defaults.adapter = async (config) => {
        attempts++;
        const err = new Error('Service Unavailable') as AxiosError;
        err.response = {
          status: 503,
          statusText: 'Service Unavailable',
          headers: {},
          config,
          data: {},
        };
        err.config = config;
        err.isAxiosError = true;
        throw err;
      };

      await expect(client.post('/orders', { item: 1 })).rejects.toThrow();
      expect(attempts).toBe(1); // No retries for unsafe write
    });

    it('retries POST on 503 when Idempotency-Key header is supplied', async () => {
      let attempts = 0;
      const client = createRetryClient({ retries: 3, retryDelay: () => 10 });

      client.defaults.adapter = async (config) => {
        attempts++;
        if (attempts <= 2) {
          const err = new Error('Service Unavailable') as AxiosError;
          err.response = {
            status: 503,
            statusText: 'Service Unavailable',
            headers: {},
            config,
            data: {},
          };
          err.config = config;
          err.isAxiosError = true;
          throw err;
        }
        return {
          data: { orderId: 'created-123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config,
        };
      };

      const res = await client.post(
        '/orders',
        { item: 1 },
        {
          headers: { 'Idempotency-Key': 'unique-uuid-val' },
        },
      );
      expect(res.data).toEqual({ orderId: 'created-123' });
      expect(attempts).toBe(3); // 1 initial + 2 retries
    });

    it('fails immediately without retries on terminal 404 client error', async () => {
      let attempts = 0;
      const client = createRetryClient({ retries: 3, retryDelay: () => 10 });

      client.defaults.adapter = async (config) => {
        attempts++;
        const err = new Error('Not Found') as AxiosError;
        err.response = {
          status: 404,
          statusText: 'Not Found',
          headers: {},
          config,
          data: { error: 'Resource not found' },
        };
        err.config = config;
        err.isAxiosError = true;
        throw err;
      };

      await expect(client.get('/missing')).rejects.toThrow();
      expect(attempts).toBe(1);
    });
  });
});
