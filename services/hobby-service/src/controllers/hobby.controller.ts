import { Request, Response } from 'express';

import { HobbyService } from '../services/hobby.service';
import {
  hobbyCreateSchema,
  hobbyListQuerySchema,
  hobbyUpdateSchema,
} from '../validators/catalog.validator';

export class HobbyController {
  constructor(private readonly hobbyService = new HobbyService()) {}

  async list(req: Request, res: Response): Promise<void> {
    const query = hobbyListQuerySchema.parse(req.query);
    const result = await this.hobbyService.list(query);
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  }

  async getById(req: Request, res: Response): Promise<void> {
    const hobby = await this.hobbyService.getById(req.params.id);
    res.status(200).json({ success: true, data: hobby });
  }

  async create(req: Request, res: Response): Promise<void> {
    const input = hobbyCreateSchema.parse(req.body);
    const hobby = await this.hobbyService.create(input);
    res.status(201).json({ success: true, data: hobby });
  }

  async update(req: Request, res: Response): Promise<void> {
    const input = hobbyUpdateSchema.parse(req.body);
    const hobby = await this.hobbyService.update(req.params.id, input);
    res.status(200).json({ success: true, data: hobby });
  }

  async delete(req: Request, res: Response): Promise<void> {
    await this.hobbyService.softDelete(req.params.id);
    res.status(200).json({ success: true, data: { deleted: true } });
  }
}
