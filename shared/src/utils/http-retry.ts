import axios, { AxiosError, AxiosInstance, AxiosRequestConfig } from 'axios';
import axiosRetry from 'axios-retry';

import { createStructuredLogger } from './logger';

const retryLogger = createStructuredLogger('http-retry');

export interface RetryClientOptions {
  baseURL?: string;
  timeout?: number;
  retries?: number;
  retryDelay?: (retryCount: number, error: AxiosError) => number;
  headers?: Record<string, string>;
  allowUnsafeWriteRetries?: boolean;
  onRetry?: (retryCount: number, error: AxiosError, requestConfig: AxiosRequestConfig) => void;
}

/**
 * Calculates exponential backoff with jitter per the Phase 4 specification:
 * - Attempt 1: 400ms + jitter (up to 100ms)
 * - Attempt 2: 800ms + jitter (up to 100ms)
 * - Attempt 3: 1600ms + jitter (up to 100ms)
 */
export function calculateRetryDelay(retryCount: number): number {
  const delay = Math.pow(2, retryCount) * 200;
  const jitter = Math.random() * 100;
  return delay + jitter;
}

/**
 * HTTP methods considered safe or idempotent by RFC 7231 / RFC 5789.
 * - Safe & Idempotent: GET, HEAD, OPTIONS
 * - Idempotent (unsafe): PUT, DELETE
 */
export const IDEMPOTENT_HTTP_METHODS = ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'] as const;

export function isIdempotentMethod(method?: string): boolean {
  if (!method) return false;
  return (IDEMPOTENT_HTTP_METHODS as readonly string[]).includes(method.toUpperCase());
}

/**
 * Check if the request carries an explicit idempotency key header.
 */
export function hasIdempotencyKey(headers?: Record<string, unknown>): boolean {
  if (!headers) return false;
  const lowerKeys = Object.keys(headers).map((k) => k.toLowerCase());
  return lowerKeys.includes('idempotency-key') || lowerKeys.includes('x-idempotency-key');
}

/**
 * Determines whether an Axios error is eligible for retry.
 *
 * Rules:
 * 1. Aborted/canceled requests are never retried.
 * 2. Unsafe writes (POST, PATCH) MUST NOT be retried unless explicitly protected by
 *    an Idempotency-Key header or allowUnsafeWriteRetries flag.
 * 3. Safe/idempotent requests (or protected writes) are retried on:
 *    - Network errors (no response received: ECONNRESET, ETIMEDOUT, ECONNREFUSED, etc.)
 *    - Transient server errors: 503 (Service Unavailable), 502, 504, or 429.
 * 4. Terminal client errors (400, 401, 403, 404, 409, 422) are never retried.
 */
export function isEligibleForRetry(error: AxiosError, allowUnsafeWriteRetries = false): boolean {
  if (axios.isCancel(error)) {
    return false;
  }

  const reqConfig = error.config;
  if (!reqConfig) {
    return false;
  }

  const method = reqConfig.method?.toUpperCase() || 'GET';
  const isSafeOrIdempotent = isIdempotentMethod(method);
  const hasKey = hasIdempotencyKey(reqConfig.headers as Record<string, unknown> | undefined);
  const explicitlyIdempotent =
    (reqConfig as unknown as { idempotent?: boolean }).idempotent === true;

  const isEligibleMethod =
    isSafeOrIdempotent || hasKey || explicitlyIdempotent || allowUnsafeWriteRetries;

  if (!isEligibleMethod) {
    // Unsafe writes without idempotency key MUST NOT be retried, even on 503 or network failure
    return false;
  }

  // Network error (no response received from upstream server)
  if (!error.response) {
    return true;
  }

  const status = error.response.status;
  // Transient status codes eligible for retry (503, 502, 504, 429, and recoverable 5xx)
  return (
    status === 503 || // Service Unavailable
    status === 502 || // Bad Gateway
    status === 504 || // Gateway Timeout
    status === 429 || // Too Many Requests / Rate Limited
    (status >= 500 && status <= 599 && status !== 501)
  );
}

/**
 * Creates an Axios client configured with exponential backoff and jitter.
 *
 * Phase guide backoff:
 * - Attempt 1: 400ms + jitter (up to 100ms)
 * - Attempt 2: 800ms + jitter (up to 100ms)
 * - Attempt 3: 1600ms + jitter (up to 100ms)
 */
export function createRetryClient(options: RetryClientOptions = {}): AxiosInstance {
  const {
    baseURL,
    timeout = 3000,
    retries = 3,
    headers = {},
    allowUnsafeWriteRetries = false,
    onRetry,
  } = options;

  const client = axios.create({
    baseURL,
    timeout,
    headers,
  });

  axiosRetry(client, {
    retries,
    retryDelay: options.retryDelay ?? calculateRetryDelay,
    retryCondition: (error: AxiosError) => {
      return isEligibleForRetry(error, allowUnsafeWriteRetries);
    },
    onRetry: (retryCount, error, requestConfig) => {
      if (onRetry) {
        onRetry(retryCount, error, requestConfig);
      } else {
        retryLogger.warn(
          `[HTTP Retry] Attempt ${retryCount} for ${requestConfig.url}: ${error.message}`,
          {
            retryCount,
            url: requestConfig.url,
            method: requestConfig.method,
            error: error.message,
          },
        );
      }
    },
  });

  return client;
}
