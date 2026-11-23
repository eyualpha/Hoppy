import { FilterQuery, Types } from 'mongoose';

import { Category } from '../models/Category';
import { Hobby, IHobby } from '../models/Hobby';
import { ProcessedReviewEvent } from '../models/ProcessedReviewEvent';
import {
  HobbyCreateInput,
  HobbyListQuery,
  HobbyUpdateInput,
  slugify,
} from '../validators/catalog.validator';

import { AppError } from './app-error';

export class HobbyService {
  async list(query: HobbyListQuery) {
    const filter: FilterQuery<IHobby> = { isDeleted: false };
    if (query.category) {
      filter.category = new Types.ObjectId(query.category);
    }
    if (query.difficulty) {
      filter.difficulty = query.difficulty;
    }
    if (query.tag) {
      filter.tags = query.tag.toLowerCase();
    }
    if (query.search) {
      filter.$text = { $search: query.search };
    }

    const skip = (query.page - 1) * query.limit;
    const hobbyQuery = Hobby.find(filter).populate('category', 'name slug icon parentCategory');
    if (query.search) {
      hobbyQuery.sort({ score: { $meta: 'textScore' } });
    } else {
      hobbyQuery.sort({ popularity: -1 });
    }

    const [items, total] = await Promise.all([
      hobbyQuery.skip(skip).limit(query.limit),
      Hobby.countDocuments(filter),
    ]);
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getById(id: string) {
    this.assertObjectId(id);
    const hobby = await Hobby.findOne({ _id: id, isDeleted: false }).populate('category');
    if (!hobby) {
      throw new AppError('Hobby not found', 404, 'HOBBY_NOT_FOUND');
    }
    return hobby;
  }

  async create(input: HobbyCreateInput) {
    if (!(await Category.exists({ _id: input.category }))) {
      throw new AppError('Category not found', 400, 'INVALID_CATEGORY');
    }
    const { category, ...hobbyFields } = input;
    const hobby = await Hobby.create({
      ...hobbyFields,
      slug: input.slug ?? slugify(input.name),
      category: new Types.ObjectId(category),
      tags: input.tags?.map((tag) => tag.toLowerCase()) ?? [],
    });
    return hobby.populate('category');
  }

  async update(id: string, input: HobbyUpdateInput) {
    this.assertObjectId(id);
    if (input.category && !(await Category.exists({ _id: input.category }))) {
      throw new AppError('Category not found', 400, 'INVALID_CATEGORY');
    }
    const { category, ...hobbyFields } = input;
    const update = {
      ...hobbyFields,
      ...(category ? { category: new Types.ObjectId(category) } : {}),
      ...(input.name && !input.slug ? { slug: slugify(input.name) } : {}),
      ...(input.tags ? { tags: input.tags.map((tag) => tag.toLowerCase()) } : {}),
    };
    const hobby = await Hobby.findOneAndUpdate({ _id: id, isDeleted: false }, update, {
      new: true,
      runValidators: true,
    }).populate('category');
    if (!hobby) {
      throw new AppError('Hobby not found', 404, 'HOBBY_NOT_FOUND');
    }
    return hobby;
  }

  async softDelete(id: string): Promise<void> {
    this.assertObjectId(id);
    const hobby = await Hobby.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { isDeleted: true },
      { new: true, runValidators: true },
    );
    if (!hobby) {
      throw new AppError('Hobby not found', 404, 'HOBBY_NOT_FOUND');
    }
  }

  async applyReviewPopularity(params: {
    eventId: string;
    targetId: string;
    rating: number;
    eventTimestamp: Date;
  }): Promise<{ updated: boolean; hobby: IHobby | null; reason?: string; increment?: number }> {
    const { eventId, targetId, rating, eventTimestamp } = params;

    // 1. Idempotency: verify this eventId has not already been processed
    const alreadyProcessed = await ProcessedReviewEvent.findOne({ eventId });
    if (alreadyProcessed) {
      return { updated: false, hobby: null, reason: 'DUPLICATE_EVENT' };
    }

    // 2. Find matching hobby by ID (ObjectId) or slug
    const isObjectId = /^[0-9a-f]{24}$/i.test(targetId);
    const query: FilterQuery<IHobby> = isObjectId
      ? { $or: [{ _id: targetId }, { slug: targetId }], isDeleted: false }
      : { slug: targetId, isDeleted: false };

    const hobby = await Hobby.findOne(query);
    if (!hobby) {
      return { updated: false, hobby: null, reason: 'TARGET_NOT_FOUND' };
    }

    // 3. Phase guide rating-times-two rule: popularity = popularity + (rating * 2)
    const popularityIncrement = rating * 2;

    const updatedHobby = await Hobby.findByIdAndUpdate(
      hobby._id,
      { $inc: { popularity: popularityIncrement } },
      { new: true },
    );

    // Record processed review event for idempotency
    await ProcessedReviewEvent.create({
      eventId,
      targetId: hobby._id.toString(),
      rating,
      popularityIncrement,
      eventTimestamp,
    });

    return { updated: true, hobby: updatedHobby, increment: popularityIncrement };
  }

  private assertObjectId(id: string): void {
    if (!/^[0-9a-f]{24}$/i.test(id)) {
      throw new AppError('Invalid hobby ID', 400, 'INVALID_HOBBY_ID');
    }
  }
}
