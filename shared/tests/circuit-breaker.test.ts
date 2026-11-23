import axios, { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import { circuitBreakerStateGauge, ResilientHttpClient } from '../src/utils/circuit-breaker';
import { createRetryClient } from '../src/utils/http-retry';

describe('ResilientHttpClient & Circuit Breaker', () => {
  const serviceName = 'test-service';

  afterEach(() => {
    // Reset gauge if needed
  });

  describe('Configuration & Default Thresholds', () => {
    it('initializes with phase-mandated defaults: 50% errors, 10s resetTimeout, 10s rollingCountTimeout, and volumeThreshold 5', () => {
      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-defaults',
      });

      expect(client.options.errorThresholdPercentage).toBe(50);
      expect(client.options.resetTimeout).toBe(10000);
      expect(client.options.rollingCountTimeout).toBe(10000);
      expect(client.options.volumeThreshold).toBe(5);
      expect(client.getState()).toBe('CLOSED');

      client.shutdown();
    });

    it('sets the Prometheus circuit breaker gauge to 0 (CLOSED) initially', async () => {
      const operationName = 'test-gauge-init';
      const client = new ResilientHttpClient({
        serviceName,
        operationName,
      });

      const metric = await circuitBreakerStateGauge.get();
      const val = metric.values.find(
        (v) => v.labels.service === serviceName && v.labels.operation === operationName,
      );
      expect(val?.value).toBe(0); // 0 = CLOSED

      client.shutdown();
    });
  });

  describe('Volume Threshold (Minimum Volume)', () => {
    it('prevents tripping OPEN when total requests are below volumeThreshold (5) even with 100% error rate', async () => {
      let attempts = 0;
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => {
        attempts++;
        const err = new Error('Downstream 500') as AxiosError;
        err.response = {
          status: 500,
          statusText: 'Internal Error',
          headers: {},
          config,
          data: {},
        };
        err.config = config;
        err.isAxiosError = true;
        throw err;
      };

      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-volume-threshold',
        volumeThreshold: 5,
        errorThresholdPercentage: 50,
        retryClient,
      });

      // Fire 3 failing requests (< 5 volumeThreshold)
      for (let i = 0; i < 3; i++) {
        await expect(client.request({ url: '/fail' })).rejects.toThrow();
      }

      // Despite 3/3 (100%) failures, circuit MUST stay CLOSED because volume < 5
      expect(client.getState()).toBe('CLOSED');
      expect(attempts).toBe(3);

      client.shutdown();
    });

    it('trips OPEN once request volume reaches volumeThreshold (5) and errors exceed 50%', async () => {
      let attempts = 0;
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => {
        attempts++;
        const err = new Error('Downstream 503') as AxiosError;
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

      const operationName = 'test-trip-open';
      const client = new ResilientHttpClient({
        serviceName,
        operationName,
        volumeThreshold: 5,
        errorThresholdPercentage: 50,
        retryClient,
      });

      // Fire 5 requests (100% fail >= 50% threshold and volume >= 5)
      for (let i = 0; i < 5; i++) {
        await expect(client.request({ url: '/fail' })).rejects.toThrow();
      }

      expect(client.getState()).toBe('OPEN');

      // Prometheus gauge should reflect 2 (OPEN)
      const metric = await circuitBreakerStateGauge.get();
      const val = metric.values.find(
        (v) => v.labels.service === serviceName && v.labels.operation === operationName,
      );
      expect(val?.value).toBe(2);

      // Fast-fail: subsequent request fails immediately without hitting downstream adapter
      const beforeAttempts = attempts;
      await expect(client.request({ url: '/fail' })).rejects.toThrow(
        /open/i, // EOPENBREAKER
      );
      expect(attempts).toBe(beforeAttempts);

      client.shutdown();
    });
  });

  describe('Fallback Result Types Matching Caller Expectations', () => {
    it('returns typed fallback object instead of throwing when circuit is OPEN or fails', async () => {
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => {
        const err = new Error('503 Service Unavailable') as AxiosError;
        err.response = {
          status: 503,
          statusText: 'Unavailable',
          headers: {},
          config,
          data: {},
        };
        err.config = config;
        err.isAxiosError = true;
        throw err;
      };

      interface TypedUserResult {
        status: 'valid' | 'absent' | 'unavailable';
        valid: boolean;
      }

      const client = new ResilientHttpClient(
        {
          serviceName,
          operationName: 'test-fallback-types',
          volumeThreshold: 1,
          errorThresholdPercentage: 50,
          retryClient,
        },
        (_err: Error): TypedUserResult => ({
          status: 'unavailable',
          valid: false,
        }),
      );

      // First call fails and invokes fallback, returning typed object
      const result1 = await client.request<TypedUserResult>({
        url: '/users/123/validate',
      });
      expect(result1).toEqual({
        status: 'unavailable',
        valid: false,
      });

      // Circuit is now OPEN
      expect(client.getState()).toBe('OPEN');

      // Subsequent call fails fast and immediately returns fallback
      const result2 = await client.request<TypedUserResult>({
        url: '/users/456/validate',
      });
      expect(result2).toEqual({
        status: 'unavailable',
        valid: false,
      });

      client.shutdown();
    });

    it('unwraps response.data on successful request', async () => {
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => ({
        data: { id: 'user-1', name: 'Alice' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      });

      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-unwrap-data',
        retryClient,
      });

      const data = await client.request<{ id: string; name: string }>({
        url: '/users/1',
      });
      expect(data).toEqual({ id: 'user-1', name: 'Alice' });

      // Raw response
      const raw = await client.requestRaw<{ id: string; name: string }>({
        url: '/users/1',
      });
      expect(raw.status).toBe(200);
      expect(raw.data).toEqual({ id: 'user-1', name: 'Alice' });

      client.shutdown();
    });
  });

  describe('HALF-OPEN Probe and Recovery', () => {
    it('transitions to HALF-OPEN after resetTimeout, and recovers to CLOSED upon successful probe', async () => {
      let isHealthy = false;
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => {
        if (!isHealthy) {
          const err = new Error('Downstream Down') as AxiosError;
          err.response = {
            status: 503,
            statusText: 'Unavailable',
            headers: {},
            config,
            data: {},
          };
          err.config = config;
          err.isAxiosError = true;
          throw err;
        }
        return {
          data: { status: 'healthy' },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      };

      const operationName = 'test-half-open-recovery';
      const client = new ResilientHttpClient({
        serviceName,
        operationName,
        volumeThreshold: 1,
        resetTimeout: 50, // Short resetTimeout for quick probe test
        retryClient,
      });

      // Trip the breaker OPEN
      await expect(client.request({ url: '/probe' })).rejects.toThrow();
      expect(client.getState()).toBe('OPEN');

      // Wait for resetTimeout to expire
      await new Promise((r) => setTimeout(r, 80));

      // Upstream service recovers
      isHealthy = true;

      // The next call executes as a probe in HALF-OPEN state
      const res = await client.request<{ status: string }>({ url: '/probe' });
      expect(res).toEqual({ status: 'healthy' });

      // Breaker recovered to CLOSED
      expect(client.getState()).toBe('CLOSED');

      const metric = await circuitBreakerStateGauge.get();
      const val = metric.values.find(
        (v) => v.labels.service === serviceName && v.labels.operation === operationName,
      );
      expect(val?.value).toBe(0); // 0 = CLOSED

      client.shutdown();
    });

    it('re-trips to OPEN if the probe request fails during HALF-OPEN', async () => {
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => {
        const err = new Error('Still Down') as AxiosError;
        err.response = {
          status: 503,
          statusText: 'Unavailable',
          headers: {},
          config,
          data: {},
        };
        err.config = config;
        err.isAxiosError = true;
        throw err;
      };

      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-half-open-refail',
        volumeThreshold: 1,
        resetTimeout: 50,
        retryClient,
      });

      // Trip OPEN
      await expect(client.request({ url: '/probe' })).rejects.toThrow();
      expect(client.getState()).toBe('OPEN');

      // Wait for probe window
      await new Promise((r) => setTimeout(r, 80));

      // Probe fails
      await expect(client.request({ url: '/probe' })).rejects.toThrow();

      // Trips back to OPEN
      expect(client.getState()).toBe('OPEN');

      client.shutdown();
    });
  });

  describe('Breaker Actually Uses the Retry Client', () => {
    it('executes retries inside the retryClient before registering a failure on the circuit breaker', async () => {
      let attempts = 0;
      let retriesCounted = 0;

      const retryClient = createRetryClient({
        retries: 3,
        onRetry: () => {
          retriesCounted++;
        },
      });

      retryClient.defaults.adapter = async (config) => {
        attempts++;
        if (attempts <= 2) {
          const err = new Error('Transient 503') as AxiosError;
          err.response = {
            status: 503,
            statusText: 'Unavailable',
            headers: {},
            config,
            data: {},
          };
          err.config = config;
          err.isAxiosError = true;
          throw err;
        }
        return {
          data: { recoveredAfterRetry: true },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      };

      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-breaker-wraps-retry',
        volumeThreshold: 1,
        retryClient,
      });

      const res = await client.request<{ recoveredAfterRetry: boolean }>({
        url: '/retry-then-success',
      });
      expect(res).toEqual({ recoveredAfterRetry: true });
      expect(retriesCounted).toBe(2);
      expect(attempts).toBe(3);

      // Because retryClient recovered the request, breaker recorded a SUCCESS and did NOT trip
      expect(client.getState()).toBe('CLOSED');
      expect(client.getStatus().stats.failures).toBe(0);

      client.shutdown();
    });
  });

  describe('Terminal Errors & errorFilter', () => {
    it('filters terminal 4xx client errors so they do not count as circuit breaker failures', async () => {
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => {
        const err = new Error('Not Found') as AxiosError;
        err.response = {
          status: 404,
          statusText: 'Not Found',
          headers: {},
          config,
          data: { error: 'Not found' },
        };
        err.config = config;
        err.isAxiosError = true;
        throw err;
      };

      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-error-filter-404',
        volumeThreshold: 1,
        errorThresholdPercentage: 50,
        retryClient,
      });

      // Fire 5 requests that return 404
      for (let i = 0; i < 5; i++) {
        await expect(client.request({ url: '/missing' })).rejects.toThrow();
      }

      // Circuit MUST stay CLOSED because 404 is a domain response, not a downstream crash
      expect(client.getState()).toBe('CLOSED');
      expect(client.getStatus().stats.failures).toBe(0);

      client.shutdown();
    });
  });

  describe('Bounded Total Attempt Time', () => {
    it('times out and bounds execution time if the operation takes too long', async () => {
      const retryClient = axios.create();
      retryClient.defaults.adapter = async () => {
        // Hang indefinitely
        await new Promise((resolve) => setTimeout(resolve, 5000));
        return {
          data: {},
          status: 200,
          statusText: 'OK',
          headers: {},
          config: {} as InternalAxiosRequestConfig,
        } as AxiosResponse;
      };

      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-bounded-timeout',
        timeout: 100, // Short timeout
        retryClient,
      });

      const start = Date.now();
      await expect(client.request({ url: '/hang' })).rejects.toThrow();
      const elapsed = Date.now() - start;

      // Must fail within a bounded time close to 100ms, not hang for 5000ms
      expect(elapsed).toBeLessThan(1000);

      client.shutdown();
    });
  });

  describe('Convenience HTTP Methods', () => {
    it('provides get, post, put, delete, and patch helper methods', async () => {
      const calledMethods: string[] = [];
      const retryClient = axios.create();
      retryClient.defaults.adapter = async (config) => {
        calledMethods.push(config.method?.toUpperCase() || '');
        return {
          data: { method: config.method },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      };

      const client = new ResilientHttpClient({
        serviceName,
        operationName: 'test-convenience-methods',
        retryClient,
      });

      await client.get('/test');
      await client.post('/test', { a: 1 });
      await client.put('/test', { a: 2 });
      await client.delete('/test');
      await client.patch('/test', { a: 3 });

      expect(calledMethods).toEqual(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']);

      client.shutdown();
    });
  });
});
