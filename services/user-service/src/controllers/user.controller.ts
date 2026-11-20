import { NextFunction, Request, Response } from 'express';

import { AppError, UserService } from '../services/user.service';
import { loginSchema, registerSchema, updateProfileSchema } from '../validators/user.validator';

export class UserController {
  private userService: UserService;

  constructor(userService?: UserService) {
    this.userService = userService ?? new UserService();
  }

  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
        return;
      }

      const result = await this.userService.register(parsed.data);
      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
        return;
      }

      const result = await this.userService.login(parsed.data);
      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        throw new AppError('User ID not found in request', 401);
      }

      const user = await this.userService.getProfile(userId);
      res.status(200).json({
        success: true,
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  }

  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        throw new AppError('User ID not found in request', 401);
      }

      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors;
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
        return;
      }

      const user = await this.userService.updateProfile(userId, parsed.data);
      res.status(200).json({
        success: true,
        message: 'Profile updated successfully',
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  }

  async validateInternal(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await this.userService.getProfile(req.params.id);
      res.status(200).json({
        success: true,
        valid: true,
        data: { id: user.id },
      });
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 404) {
        res.status(404).json({
          success: false,
          valid: false,
          message: 'User not found',
          code: 'USER_NOT_FOUND',
        });
        return;
      }
      next(error);
    }
  }
}
