export * from './circuit-breaker';
export * from './health';
export * from './http-retry';
export * from './metrics';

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
