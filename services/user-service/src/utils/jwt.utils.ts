import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';

import { config } from '../config';
import { TokenPayload } from '../models/user.model';

export function generateAccessToken(payload: TokenPayload): string {
  const options: SignOptions = {
    expiresIn: config.jwt.accessExpiry as SignOptions['expiresIn'],
    issuer: 'hoppy-user-service',
    subject: payload.userId,
  };
  return jwt.sign(payload, config.jwt.accessSecret, options);
}

export function generateRefreshToken(payload: TokenPayload): string {
  const options: SignOptions = {
    expiresIn: config.jwt.refreshExpiry as SignOptions['expiresIn'],
    issuer: 'hoppy-user-service',
    subject: payload.userId,
  };
  return jwt.sign(payload, config.jwt.refreshSecret, options);
}

export function verifyAccessToken(token: string): TokenPayload & JwtPayload {
  return jwt.verify(token, config.jwt.accessSecret) as TokenPayload & JwtPayload;
}

export function verifyRefreshToken(token: string): TokenPayload & JwtPayload {
  return jwt.verify(token, config.jwt.refreshSecret) as TokenPayload & JwtPayload;
}
