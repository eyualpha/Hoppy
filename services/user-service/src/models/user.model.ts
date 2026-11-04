import { User } from '@prisma/client';

export { User };

/** A user object without the password hash — safe for API responses */
export type SafeUser = Omit<User, 'passwordHash'>;

/** Shape of the token payload embedded in JWTs */
export interface TokenPayload {
  userId: string;
  email: string;
}

/** The response returned on successful authentication */
export interface AuthResponse {
  user: SafeUser;
  accessToken: string;
  refreshToken: string;
}
