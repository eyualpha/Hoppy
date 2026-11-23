export * from './circuit-breaker';
export * from './health';
export * from './http-retry';
export * from './logger';
export * from './metrics';
export * from './request-context';
export * from './tracing';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: Record<string, string[]>;
  timestamp: string;
}

export function formatSuccessResponse<T>(data: T, message?: string): ApiResponse<T> {
  return {
    success: true,
    message,
    data,
    timestamp: new Date().toISOString(),
  };
}

export function formatErrorResponse(
  message: string,
  errors?: Record<string, string[]>,
): ApiResponse<never> {
  return {
    success: false,
    message,
    errors,
    timestamp: new Date().toISOString(),
  };
}
