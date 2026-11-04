import { Request, Response } from 'express';

import { requestIdMiddleware } from '../../src/middleware/request-id.middleware';

describe('requestIdMiddleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let nextFn: jest.Mock;
  const setHeaders: Record<string, string> = {};

  beforeEach(() => {
    jest.clearAllMocks();
    mockReq = {
      headers: {},
    };
    mockRes = {
      setHeader: jest.fn((key: string, value: string) => {
        setHeaders[key] = value;
        return mockRes as Response;
      }),
    };
    nextFn = jest.fn();
  });

  it('should generate a new UUIDv4 when no request or correlation IDs are present', () => {
    requestIdMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockReq.headers?.['x-request-id']).toBeDefined();
    expect(mockReq.headers?.['x-correlation-id']).toBeDefined();
    expect(mockReq.headers?.['x-request-id']).toBe(mockReq.headers?.['x-correlation-id']);

    expect(mockRes.setHeader).toHaveBeenCalledWith(
      'X-Request-ID',
      mockReq.headers?.['x-request-id'],
    );
    expect(mockRes.setHeader).toHaveBeenCalledWith(
      'X-Correlation-ID',
      mockReq.headers?.['x-correlation-id'],
    );
    expect(nextFn).toHaveBeenCalled();
  });

  it('should preserve incoming x-correlation-id and sync x-request-id to it', () => {
    const existingCorrelationId = 'client-correlation-uuid-9999';
    mockReq.headers = {
      'x-correlation-id': existingCorrelationId,
    };

    requestIdMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockReq.headers['x-correlation-id']).toBe(existingCorrelationId);
    expect(mockReq.headers['x-request-id']).toBe(existingCorrelationId);
    expect(mockRes.setHeader).toHaveBeenCalledWith('X-Correlation-ID', existingCorrelationId);
    expect(mockRes.setHeader).toHaveBeenCalledWith('X-Request-ID', existingCorrelationId);
  });

  it('should sanitize and strip untrusted incoming x-user-id header to prevent identity spoofing', () => {
    mockReq.headers = {
      'x-user-id': 'spoofed-attacker-user-id',
    };

    requestIdMiddleware(mockReq as Request, mockRes as Response, nextFn);

    expect(mockReq.headers['x-user-id']).toBeUndefined();
    expect(nextFn).toHaveBeenCalled();
  });

  it('should generate W3C traceparent header if absent and preserve it if present', () => {
    requestIdMiddleware(mockReq as Request, mockRes as Response, nextFn);
    expect(mockReq.headers?.['traceparent']).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);

    const customTraceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    mockReq.headers = { traceparent: customTraceparent };
    requestIdMiddleware(mockReq as Request, mockRes as Response, nextFn);
    expect(mockReq.headers['traceparent']).toBe(customTraceparent);
  });
});
