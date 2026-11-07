import { NextFunction, Request, Response } from 'express';

import { internalAuthMiddleware } from '../../src/middleware/internal-auth.middleware';

jest.mock('../../src/config', () => ({
  config: { internalServiceKey: 'trusted-service-key' },
}));

describe('internalAuthMiddleware', () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: jest.MockedFunction<NextFunction>;

  beforeEach(() => {
    const status = jest.fn().mockReturnThis();
    req = { header: jest.fn() };
    res = { status, json: jest.fn() } as unknown as Response;
    next = jest.fn();
  });

  it('rejects missing credentials', () => {
    internalAuthMiddleware(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects incorrect credentials and accepts the configured service key', () => {
    jest
      .mocked(req.header!)
      .mockReturnValueOnce('wrong-key')
      .mockReturnValueOnce('trusted-service-key');

    internalAuthMiddleware(req as Request, res as Response, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();

    internalAuthMiddleware(req as Request, res as Response, next);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
