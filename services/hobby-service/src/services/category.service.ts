import { Types } from 'mongoose';

import { Category } from '../models/Category';
import { Hobby } from '../models/Hobby';
import { CategoryCreateInput, CategoryUpdateInput, slugify } from '../validators/catalog.validator';

import { AppError } from './app-error';

export class CategoryService {
  async list(parentId?: string) {
    const filter =
      parentId === undefined
        ? {}
        : { parentCategory: parentId === 'root' ? null : new Types.ObjectId(parentId) };
    return Category.find(filter).sort({ name: 1 });
  }

  async getById(id: string) {
    this.assertObjectId(id);
    const category = await Category.findById(id);
    if (!category) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }
    const children = await Category.find({ parentCategory: category._id }).sort({ name: 1 });
    return { ...category.toObject(), children };
  }

  async create(input: CategoryCreateInput) {
    const parentId = input.parentCategory ?? null;
    if (parentId) {
      await this.requireCategory(parentId);
    }
    return Category.create({
      ...input,
      slug: input.slug ?? slugify(input.name),
      parentCategory: parentId ? new Types.ObjectId(parentId) : null,
    });
  }

  async update(id: string, input: CategoryUpdateInput) {
    this.assertObjectId(id);
    const existing = await Category.findById(id);
    if (!existing) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }

    if (input.parentCategory !== undefined && input.parentCategory !== null) {
      await this.assertValidParent(id, input.parentCategory);
    }

    const { parentCategory, ...categoryFields } = input;
    const update = {
      ...categoryFields,
      ...(parentCategory !== undefined
        ? {
            parentCategory: parentCategory ? new Types.ObjectId(parentCategory) : null,
          }
        : {}),
      ...(input.name && !input.slug ? { slug: slugify(input.name) } : {}),
    };
    const category = await Category.findByIdAndUpdate(id, update, {
      new: true,
      runValidators: true,
    });
    if (!category) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }
    return category;
  }

  async delete(id: string): Promise<void> {
    this.assertObjectId(id);
    const category = await Category.findById(id);
    if (!category) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }

    const [hasChildren, hasHobbies] = await Promise.all([
      Category.exists({ parentCategory: category._id }),
      Hobby.exists({ category: category._id }),
    ]);
    if (hasChildren || hasHobbies) {
      throw new AppError(
        'Category cannot be deleted while it has children or associated hobbies',
        409,
        'CATEGORY_IN_USE',
      );
    }
    await Category.deleteOne({ _id: category._id });
  }

  private async assertValidParent(categoryId: string, parentId: string): Promise<void> {
    if (categoryId.toLowerCase() === parentId.toLowerCase()) {
      throw new AppError('A category cannot be its own parent', 400, 'CATEGORY_CYCLE');
    }

    let currentId: Types.ObjectId | null = new Types.ObjectId(parentId);
    const visited = new Set<string>();
    while (currentId) {
      const currentKey = currentId.toString();
      if (currentKey === categoryId.toLowerCase() || visited.has(currentKey)) {
        throw new AppError('Category parent would create a cycle', 400, 'CATEGORY_CYCLE');
      }
      visited.add(currentKey);
      const parent: { parentCategory: Types.ObjectId | null } | null =
        await Category.findById(currentId).select('parentCategory');
      if (!parent) {
        throw new AppError('Parent category not found', 400, 'INVALID_PARENT_CATEGORY');
      }
      currentId = parent.parentCategory ?? null;
    }
  }

  private async requireCategory(id: string): Promise<void> {
    if (!(await Category.exists({ _id: id }))) {
      throw new AppError('Parent category not found', 400, 'INVALID_PARENT_CATEGORY');
    }
  }

  private assertObjectId(id: string): void {
    if (!/^[0-9a-f]{24}$/i.test(id)) {
      throw new AppError('Invalid category ID', 400, 'INVALID_CATEGORY_ID');
    }
  }
}
