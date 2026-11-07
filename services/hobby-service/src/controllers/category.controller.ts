import { Request, Response } from 'express';

import { CategoryService } from '../services/category.service';
import {
  categoryCreateSchema,
  categoryListQuerySchema,
  categoryUpdateSchema,
} from '../validators/catalog.validator';

export class CategoryController {
  constructor(private readonly categoryService = new CategoryService()) {}

  async list(req: Request, res: Response): Promise<void> {
    const { parentId } = categoryListQuerySchema.parse(req.query);
    const categories = await this.categoryService.list(parentId);
    res.status(200).json({ success: true, data: categories });
  }

  async getById(req: Request, res: Response): Promise<void> {
    const category = await this.categoryService.getById(req.params.id);
    res.status(200).json({ success: true, data: category });
  }

  async create(req: Request, res: Response): Promise<void> {
    const input = categoryCreateSchema.parse(req.body);
    const category = await this.categoryService.create(input);
    res.status(201).json({ success: true, data: category });
  }

  async update(req: Request, res: Response): Promise<void> {
    const input = categoryUpdateSchema.parse(req.body);
    const category = await this.categoryService.update(req.params.id, input);
    res.status(200).json({ success: true, data: category });
  }

  async delete(req: Request, res: Response): Promise<void> {
    await this.categoryService.delete(req.params.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  }
}
