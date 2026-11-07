import { Category } from '../../src/models/Category';
import { Hobby } from '../../src/models/Hobby';
import { CategoryService } from '../../src/services/category.service';

jest.mock('../../src/models/Category', () => ({
  Category: {
    deleteOne: jest.fn(),
    exists: jest.fn(),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
  },
}));
jest.mock('../../src/models/Hobby', () => ({
  Hobby: { exists: jest.fn() },
}));

describe('CategoryService', () => {
  const service = new CategoryService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prevents deleting categories referenced by hobbies, including deleted hobbies', async () => {
    const category = { _id: '507f1f77bcf86cd799439011' };
    (Category.findById as jest.Mock).mockResolvedValue(category);
    (Category.exists as jest.Mock).mockResolvedValue(null);
    (Hobby.exists as jest.Mock).mockResolvedValue({ _id: '507f1f77bcf86cd799439012' });

    await expect(service.delete(category._id)).rejects.toMatchObject({
      statusCode: 409,
      code: 'CATEGORY_IN_USE',
    });
    expect(Hobby.exists).toHaveBeenCalledWith({ category: category._id });
    expect(Category.deleteOne).not.toHaveBeenCalled();
  });

  it('rejects a parent change that would create a cycle', async () => {
    const categoryId = '507f1f77bcf86cd799439011';
    const parentId = '507f1f77bcf86cd799439012';
    (Category.findById as jest.Mock)
      .mockResolvedValueOnce({ _id: categoryId })
      .mockReturnValueOnce({
        select: jest.fn().mockResolvedValue({ parentCategory: categoryId }),
      });

    await expect(
      service.update(categoryId, { parentCategory: parentId }),
    ).rejects.toMatchObject({ code: 'CATEGORY_CYCLE' });
    expect(Category.findByIdAndUpdate).not.toHaveBeenCalled();
  });
});
