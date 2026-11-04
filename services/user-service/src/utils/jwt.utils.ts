import jwt, { JwtPayload, SignOptions, VerifyOptions } from 'jsonwebtoken';

import { config } from '../config';
import { TokenPayload } from '../models/user.model';

const JWT_ISSUER = 'hoppy-user-service';
const JWT_ALGORITHM = 'HS256';

export function generateAccessToken(payload: TokenPayload): string {
  const options: SignOptions = {
    algorithm: JWT_ALGORITHM,
    expiresIn: config.jwt.accessExpiry as SignOptions['expiresIn'],
    issuer: JWT_ISSUER,
    subject: payload.userId,
  };
  return jwt.sign(payload, config.jwt.accessSecret, options);
}

export function generateRefreshToken(payload: TokenPayload): string {
  const options: SignOptions = {
    algorithm: JWT_ALGORITHM,
    expiresIn: config.jwt.refreshExpiry as SignOptions['expiresIn'],
    issuer: JWT_ISSUER,
    subject: payload.userId,
  };
  return jwt.sign(payload, config.jwt.refreshSecret, options);
}

export function verifyAccessToken(token: string): TokenPayload & JwtPayload {
  const options: VerifyOptions = {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
  };
  return jwt.verify(token, config.jwt.accessSecret, options) as TokenPayload & JwtPayload;
}

export function verifyRefreshToken(token: string): TokenPayload & JwtPayload {
  const options: VerifyOptions = {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
  };
  return jwt.verify(token, config.jwt.refreshSecret, options) as TokenPayload & JwtPayload;
}
