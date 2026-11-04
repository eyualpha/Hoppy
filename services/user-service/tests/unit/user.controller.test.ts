import { Request, Response } from 'express';

import { UserController } from '../../src/controllers/user.controller';
import { AppError, UserService } from '../../src/services/user.service';

describe('UserController', () => {
  let userController: UserController;
  let mockUserService: jest.Mocked<UserService>;
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let nextFn: jest.Mock;

  const mockSafeUser = {
    id: 'user-uuid-1234',
    email: 'test@example.com',
    username: 'testuser',
    firstName: 'Test',
    lastName: 'User',
    bio: 'Test bio',
    avatarUrl: 'https://example.com/avatar.jpg',
    interests: ['tech'],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockAuthResponse = {
    user: mockSafeUser,
    accessToken: 'mock-access-token',
    refreshToken: 'mock-refresh-token',
  };

  beforeEach(() => {
    jest.clearAllMocks();

    mockUserService = {
      register: jest.fn(),
      login: jest.fn(),
      getProfile: jest.fn(),
      updateProfile: jest.fn(),
    } as unknown as jest.Mocked<UserService>;

    userController = new UserController(mockUserService);

    mockReq = {
      body: {},
      headers: {},
    };
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFn = jest.fn();
  });

  describe('register', () => {
    it('should return 201 with auth response when registration succeeds', async () => {
      mockReq.body = {
        email: 'test@example.com',
        username: 'testuser',
        password: 'ValidPassword123!',
      };
      mockUserService.register.mockResolvedValue(mockAuthResponse);

      await userController.register(mockReq as Request, mockRes as Response, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(201);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message: 'User registered successfully',
        data: mockAuthResponse,
      });
      expect(nextFn).not.toHaveBeenCalled();
    });

    it('should return 400 with validation errors when request body is invalid', async () => {
      mockReq.body = {
        email: 'invalid-email',
        username: 'ab',
        password: 'short',
      };

      await userController.register(mockReq as Request, mockRes as Response, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Validation failed',
        errors: expect.any(Object),
      });
      expect(mockUserService.register).not.toHaveBeenCalled();
    });

    it('should pass service errors (e.g. 409 Conflict) to next()', async () => {
      mockReq.body = {
        email: 'test@example.com',
        username: 'testuser',
        password: 'ValidPassword123!',
      };
      const conflictError = new AppError('Email already registered', 409);
      mockUserService.register.mockRejectedValue(conflictError);

      await userController.register(mockReq as Request, mockRes as Response, nextFn);

      expect(nextFn).toHaveBeenCalledWith(conflictError);
    });
  });

  describe('login', () => {
    it('should return 200 with auth response when credentials are valid', async () => {
      mockReq.body = {
        email: 'test@example.com',
        password: 'ValidPassword123!',
      };
      mockUserService.login.mockResolvedValue(mockAuthResponse);

      await userController.login(mockReq as Request, mockRes as Response, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message: 'Login successful',
        data: mockAuthResponse,
      });
      expect(nextFn).not.toHaveBeenCalled();
    });

    it('should return 400 when login payload fails validation', async () => {
      mockReq.body = {
        email: 'not-an-email',
        password: '',
      };

      await userController.login(mockReq as Request, mockRes as Response, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Validation failed',
        errors: expect.any(Object),
      });
      expect(mockUserService.login).not.toHaveBeenCalled();
    });

    it('should pass 401 invalid credentials error to next()', async () => {
      mockReq.body = {
        email: 'test@example.com',
        password: 'WrongPassword!',
      };
      const authError = new AppError('Invalid email or password', 401);
      mockUserService.login.mockRejectedValue(authError);

      await userController.login(mockReq as Request, mockRes as Response, nextFn);

      expect(nextFn).toHaveBeenCalledWith(authError);
    });
  });

  describe('getProfile', () => {
    it('should return 200 with user profile for authenticated user', async () => {
      mockReq.user = { userId: mockSafeUser.id, email: mockSafeUser.email };
      mockUserService.getProfile.mockResolvedValue(mockSafeUser);

      await userController.getProfile(mockReq as Request, mockRes as Response, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: { user: mockSafeUser },
      });
    });

    it('should pass 401 to next() if req.user is missing', async () => {
      mockReq.user = undefined;

      await userController.getProfile(mockReq as Request, mockRes as Response, nextFn);

      expect(nextFn).toHaveBeenCalledWith(expect.any(AppError));
      expect(nextFn.mock.calls[0][0].statusCode).toBe(401);
    });
  });

  describe('updateProfile', () => {
    it('should return 200 with updated user profile on valid input', async () => {
      mockReq.user = { userId: mockSafeUser.id, email: mockSafeUser.email };
      mockReq.body = { bio: 'New bio description' };
      const updatedUser = { ...mockSafeUser, bio: 'New bio description' };
      mockUserService.updateProfile.mockResolvedValue(updatedUser);

      await userController.updateProfile(mockReq as Request, mockRes as Response, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message: 'Profile updated successfully',
        data: { user: updatedUser },
      });
    });

    it('should return 400 when update payload fails validation', async () => {
      mockReq.user = { userId: mockSafeUser.id, email: mockSafeUser.email };
      mockReq.body = { avatarUrl: 'invalid-not-a-url' };

      await userController.updateProfile(mockReq as Request, mockRes as Response, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: false,
        message: 'Validation failed',
        errors: expect.any(Object),
      });
    });
  });
});
