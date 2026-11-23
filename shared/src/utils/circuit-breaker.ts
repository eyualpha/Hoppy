import { AxiosError, AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import CircuitBreaker from 'opossum';
import { Gauge, register as defaultRegistry } from 'prom-client';

import { createRetryClient } from './http-retry';
import { createStructuredLogger } from './logger';
import { getRequestContext } from './request-context';

const breakerLogger = createStructuredLogger('circuit-breaker');

// Prometheus gauge for circuit breaker state (0 = CLOSED, 1 = HALF-OPEN, 2 = OPEN)
export const circuitBreakerStateGauge =
  (defaultRegistry.getSingleMetric('circuit_breaker_state') as Gauge<string>) ||
  new Gauge({
    name: 'circuit_breaker_state',
    help: 'State of the circuit breaker: 0=CLOSED, 1=HALF_OPEN, 2=OPEN',
    labelNames: ['service', 'operation'],
  });

export interface BreakerConfig {
  serviceName: string;
  operationName: string;
  timeout?: number; // Total timeout for the operation (ms), default 5000ms
  errorThresholdPercentage?: number; // % failures before opening, default 50% per NFR-REL-001
  resetTimeout?: number; // Time before attempting half-open probe (ms), default 10000ms per NFR-REL-001
  rollingCountTimeout?: number; // Window for evaluating error rate (ms), default 10000ms
  volumeThreshold?: number; // Minimum requests in rolling window before threshold evaluation (default: 5)
  retryClient?: AxiosInstance; // Custom retry client; defaults to createRetryClient()
  baseURL?: string;
  allowUnsafeWriteRetries?: boolean;
  errorFilter?: (error: unknown) => boolean;
  fallback?: FallbackFunction;
}

export type FallbackFunction<T = unknown> = (error: Error, ...args: unknown[]) => Promise<T> | T;

function isAxiosResponse(val: unknown): val is AxiosResponse {
  return Boolean(
    val &&
    typeof val === 'object' &&
    'status' in val &&
    typeof (val as AxiosResponse).status === 'number' &&
    'headers' in val &&
    'config' in val &&
    'data' in val,
  );
}

export class ResilientHttpClient {
  private breaker: CircuitBreaker<[AxiosRequestConfig], AxiosResponse>;
  private retryClient: AxiosInstance;
  public readonly serviceName: string;
  public readonly operationName: string;
  public readonly options: CircuitBreaker.Options;

  constructor(config: BreakerConfig, fallbackFn?: FallbackFunction) {
    this.serviceName = config.serviceName;
    this.operationName = config.operationName;

    // The breaker wraps the retry client to ensure retries occur before tripping
    this.retryClient =
      config.retryClient ??
      createRetryClient({
        baseURL: config.baseURL,
        timeout: config.timeout ?? 3000,
        allowUnsafeWriteRetries: config.allowUnsafeWriteRetries ?? false,
      });

    /**
     * Volume threshold (minimum volume):
     * Requires at least volumeThreshold requests within rollingCountTimeout before evaluating
     * errorThresholdPercentage. Documented: prevents a single failure from prematurely tripping
     * the breaker open before a statistically meaningful sample is reached.
     */
    const defaultErrorFilter = (err: unknown): boolean => {
      // Terminal client errors (4xx) are normal domain responses and must not trip the circuit
      const status = (err as AxiosError)?.response?.status;
      return Boolean(status && status >= 400 && status < 500);
    };

    this.options = {
      timeout: config.timeout ?? 5000,
      errorThresholdPercentage: config.errorThresholdPercentage ?? 50,
      resetTimeout: config.resetTimeout ?? 10000,
      rollingCountTimeout: config.rollingCountTimeout ?? 10000,
      volumeThreshold: config.volumeThreshold ?? 5,
      errorFilter: config.errorFilter ?? defaultErrorFilter,
    };

    const callHttp = async (reqConfig: AxiosRequestConfig): Promise<AxiosResponse> => {
      return this.retryClient(reqConfig);
    };

    this.breaker = new CircuitBreaker(callHttp, this.options);

    const activeFallback = fallbackFn ?? config.fallback;
    if (activeFallback) {
      this.breaker.fallback(activeFallback);
    }

    this.registerMetrics();
  }

  private registerMetrics(): void {
    // Initial CLOSED state
    circuitBreakerStateGauge.set({ service: this.serviceName, operation: this.operationName }, 0);

    this.breaker.on('close', () => {
      circuitBreakerStateGauge.set({ service: this.serviceName, operation: this.operationName }, 0);
      breakerLogger.info(`Circuit breaker closed for ${this.serviceName}:${this.operationName}`, {
        service: this.serviceName,
        operation: this.operationName,
        state: 'CLOSED',
      });
    });

    this.breaker.on('halfOpen', () => {
      circuitBreakerStateGauge.set({ service: this.serviceName, operation: this.operationName }, 1);
      breakerLogger.warn(
        `Circuit breaker half-opened for ${this.serviceName}:${this.operationName}`,
        {
          service: this.serviceName,
          operation: this.operationName,
          state: 'HALF_OPEN',
        },
      );
    });

    this.breaker.on('open', () => {
      circuitBreakerStateGauge.set({ service: this.serviceName, operation: this.operationName }, 2);
      breakerLogger.error(
        `Circuit breaker tripped OPEN for ${this.serviceName}:${this.operationName}`,
        {
          service: this.serviceName,
          operation: this.operationName,
          state: 'OPEN',
        },
      );
    });

    this.breaker.on('fallback', (_result: unknown, err: unknown) => {
      breakerLogger.warn(
        `Circuit breaker fallback executed for ${this.serviceName}:${this.operationName}`,
        {
          service: this.serviceName,
          operation: this.operationName,
          error: (err as Error)?.message,
        },
      );
    });
  }

  private injectTraceContext(config: AxiosRequestConfig): AxiosRequestConfig {
    const reqCtx = getRequestContext();
    if (reqCtx) {
      config.headers = config.headers || {};
      if (!config.headers['x-request-id'] && reqCtx.requestId) {
        config.headers['x-request-id'] = reqCtx.requestId;
      }
      if (!config.headers['x-correlation-id'] && reqCtx.correlationId) {
        config.headers['x-correlation-id'] = reqCtx.correlationId;
      }
      if (!config.headers['traceparent'] && reqCtx.traceparent) {
        config.headers['traceparent'] = reqCtx.traceparent;
      }
    }
    return config;
  }

  /**
   * Fire request through the circuit breaker and underlying retry client.
   * If normal response succeeds, returns response.data.
   * If fallback executes, returns fallback typed value directly.
   */
  public async request<T = unknown>(config: AxiosRequestConfig): Promise<T> {
    const res = await this.breaker.fire(this.injectTraceContext(config));
    if (isAxiosResponse(res)) {
      return res.data;
    }
    return res as unknown as T;
  }

  /**
   * Returns the raw AxiosResponse (or fallback result).
   */
  public async requestRaw<T = unknown>(config: AxiosRequestConfig): Promise<AxiosResponse<T>> {
    const res = await this.breaker.fire(this.injectTraceContext(config));
    return res as AxiosResponse<T>;
  }

  public async get<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return this.request<T>({ ...config, method: 'GET', url });
  }

  public async post<T = unknown>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    return this.request<T>({ ...config, method: 'POST', url, data });
  }

  public async put<T = unknown>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    return this.request<T>({ ...config, method: 'PUT', url, data });
  }

  public async delete<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return this.request<T>({ ...config, method: 'DELETE', url });
  }

  public async patch<T = unknown>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    return this.request<T>({ ...config, method: 'PATCH', url, data });
  }

  /**
   * Execute an arbitrary asynchronous action through the circuit breaker.
   */
  public async execute<T = unknown>(
    action: () => Promise<T>,
    fallback?: (err: Error) => Promise<T> | T,
  ): Promise<T> {
    const customBreaker = new CircuitBreaker(action, {
      timeout: this.options.timeout,
      errorThresholdPercentage: this.options.errorThresholdPercentage,
      resetTimeout: this.options.resetTimeout,
      rollingCountTimeout: this.options.rollingCountTimeout,
      volumeThreshold: this.options.volumeThreshold,
      errorFilter: this.options.errorFilter,
    });

    if (fallback) {
      customBreaker.fallback(fallback);
    }

    return customBreaker.fire();
  }

  public getStatus(): {
    state: 'CLOSED' | 'HALF_OPEN' | 'OPEN';
    stats: CircuitBreaker.Stats;
  } {
    return {
      state: this.breaker.opened ? 'OPEN' : this.breaker.halfOpen ? 'HALF_OPEN' : 'CLOSED',
      stats: this.breaker.stats,
    };
  }

  public getState(): 'CLOSED' | 'HALF_OPEN' | 'OPEN' {
    return this.getStatus().state;
  }

  public get isClosed(): boolean {
    return this.breaker.closed;
  }

  public get isOpen(): boolean {
    return this.breaker.opened;
  }

  public get isHalfOpen(): boolean {
    return this.breaker.halfOpen;
  }

  public open(): void {
    this.breaker.open();
  }

  public close(): void {
    this.breaker.close();
  }

  public shutdown(): void {
    this.breaker.shutdown();
  }

  public clearCache(): void {
    this.breaker.clearCache();
  }

  public getCircuitBreaker(): CircuitBreaker<[AxiosRequestConfig], AxiosResponse> {
    return this.breaker;
  }

  public getRetryClient(): AxiosInstance {
    return this.retryClient;
  }
}
