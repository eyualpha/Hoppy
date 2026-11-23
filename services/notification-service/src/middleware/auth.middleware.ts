import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';

import { config } from '../config';

/* eslint-disable @typescript-eslint/no-namespace */
declare global {
  namespace Express {
    interface Request {
      user?: { userId: string; email: string };
    }
  }
}
/* eslint-enable @typescript-eslint/no-namespace */

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    try {
      const token = authHeader.slice(7).trim();
      const decoded = jwt.verify(token, config.jwtAccessSecret, { algorithms: ['HS256'] }) as
        (JwtPayload & { userId?: string; email?: string }) | undefined;
      const userId = decoded?.userId || decoded?.sub;
      if (!userId) {
        throw new Error('Token has no user identity');
      }
      req.user = { userId, email: decoded.email || '' };
      next();
      return;
    } catch {
      res.status(401).json({ success: false, message: 'Invalid or expired access token' });
      return;
    }
  }

  const gatewayUserId = req.header('x-user-id');
  if (gatewayUserId && gatewayUserId.trim().length > 0) {
    req.user = { userId: gatewayUserId.trim(), email: '' };
    next();
    return;
  }

  res.status(401).json({ success: false, message: 'Authentication required' });
}
