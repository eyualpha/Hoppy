import jwt from 'jsonwebtoken';

import { config } from '../../src/config';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../src/utils/jwt.utils';

describe('JWT Utilities', () => {
  const payload = {
    userId: '123e4567-e89b-12d3-a456-426614174000',
    email: 'test@example.com',
  };

  it('should generate and verify an access token', () => {
    const token = generateAccessToken(payload);
    expect(typeof token).toBe('string');

    const decoded = verifyAccessToken(token);
    expect(decoded.userId).toBe(payload.userId);
    expect(decoded.email).toBe(payload.email);
    expect(decoded.iss).toBe('hoppy-user-service');
    expect(decoded.sub).toBe(payload.userId);
    expect(decoded.exp).toBeDefined();
    expect(decoded.iat).toBeDefined();
  });

  it('should generate and verify a refresh token', () => {
    const token = generateRefreshToken(payload);
    expect(typeof token).toBe('string');

    const decoded = verifyRefreshToken(token);
    expect(decoded.userId).toBe(payload.userId);
    expect(decoded.email).toBe(payload.email);
    expect(decoded.iss).toBe('hoppy-user-service');
    expect(decoded.sub).toBe(payload.userId);
    expect(decoded.exp).toBeDefined();
    expect(decoded.iat).toBeDefined();
  });

  it('should ensure access and refresh tokens use separate secrets', () => {
    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    // Verifying access token with refresh secret must fail
    expect(() => verifyRefreshToken(accessToken)).toThrow();

    // Verifying refresh token with access secret must fail
    expect(() => verifyAccessToken(refreshToken)).toThrow();
  });

  it('should reject an expired token with TokenExpiredError', () => {
    const expiredToken = jwt.sign(payload, config.jwt.accessSecret, {
      expiresIn: -10, // already expired
      issuer: 'hoppy-user-service',
      algorithm: 'HS256',
    });

    expect(() => verifyAccessToken(expiredToken)).toThrow(jwt.TokenExpiredError);
  });

  it('should reject a tampered token with JsonWebTokenError', () => {
    const validToken = generateAccessToken(payload);
    const tamperedToken = validToken.slice(0, -5) + 'abcde';

    expect(() => verifyAccessToken(tamperedToken)).toThrow(jwt.JsonWebTokenError);
  });

  it('should reject tokens from an untrusted issuer', () => {
    const untrustedToken = jwt.sign(payload, config.jwt.accessSecret, {
      expiresIn: '15m',
      issuer: 'rogue-service',
      algorithm: 'HS256',
    });

    expect(() => verifyAccessToken(untrustedToken)).toThrow(jwt.JsonWebTokenError);
  });
});
