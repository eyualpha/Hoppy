import { Category } from '../../src/models/Category';
import { Hobby } from '../../src/models/Hobby';
import { AppError } from '../../src/services/app-error';
import { HobbyService } from '../../src/services/hobby.service';
import { HobbyListQuery } from '../../src/validators/catalog.validator';

jest.mock('../../src/models/Category', () => ({
  Category: { exists: jest.fn() },
}));
jest.mock('../../src/models/Hobby', () => ({
  Hobby: {
    countDocuments: jest.fn(),
    create: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
  },
}));

describe('HobbyService', () => {
  const service = new HobbyService();

  function mockListQuery(items: unknown[] = [], total = items.length) {
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue(items),
    };
    (Hobby.find as jest.Mock).mockReturnValue(query);
    (Hobby.countDocuments as jest.Mock).mockResolvedValue(total);
    return query;
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('excludes deleted hobbies from list queries', async () => {
    mockListQuery();

    const result = await service.list({
      page: 1,
      limit: 10,
    });

    expect(Hobby.find).toHaveBeenCalledWith({ isDeleted: false });
    expect(result.pagination.total).toBe(0);
  });

  it('combines search and filters, populates categories, and paginates results', async () => {
    const categoryId = '507f1f77bcf86cd799439011';
    const query = mockListQuery([], 1);
    const filters: HobbyListQuery = {
      category: categoryId,
      difficulty: 'advanced',
      tag: 'climbing',
      search: 'mountain trails',
      page: 2,
      limit: 5,
    };

    const result = await service.list(filters);

    expect(Hobby.find).toHaveBeenCalledTimes(1);
    const filter = (Hobby.find as jest.Mock).mock.calls[0][0];
    expect(filter).toMatchObject({
      isDeleted: false,
      difficulty: 'advanced',
      tags: 'climbing',
      $text: { $search: 'mountain trails' },
    });
    expect(filter.category.toString()).toBe(categoryId);
    expect(Hobby.countDocuments).toHaveBeenCalledWith(filter);
    expect(query.populate).toHaveBeenCalledWith('category', 'name slug icon parentCategory');
    expect(query.sort).toHaveBeenCalledWith({ score: { $meta: 'textScore' } });
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(query.limit).toHaveBeenCalledWith(5);
    expect(result.pagination).toEqual({ page: 2, limit: 5, total: 1, totalPages: 1 });
  });

  it('returns an empty result page when combined filters have no matches', async () => {
    const query = mockListQuery([], 0);

    const result = await service.list({
      category: '507f1f77bcf86cd799439011',
      difficulty: 'beginner',
      tag: 'pottery',
      search: 'wheel throwing',
      page: 3,
      limit: 10,
    });

    expect(result.items).toEqual([]);
    expect(result.pagination).toEqual({ page: 3, limit: 10, total: 0, totalPages: 0 });
    expect(Hobby.find).toHaveBeenCalledWith(
      expect.objectContaining({
        isDeleted: false,
        difficulty: 'beginner',
        tags: 'pottery',
        $text: { $search: 'wheel throwing' },
      }),
    );
    expect(query.skip).toHaveBeenCalledWith(20);
  });

  it('orders default listings by popularity and honors the maximum page size', async () => {
    const query = mockListQuery([], 103);

    const result = await service.list({ page: 2, limit: 50 });

    expect(query.sort).toHaveBeenCalledWith({ popularity: -1 });
    expect(query.skip).toHaveBeenCalledWith(50);
    expect(query.limit).toHaveBeenCalledWith(50);
    expect(result.pagination).toEqual({ page: 2, limit: 50, total: 103, totalPages: 3 });
  });

  it('soft-deletes rather than physically deleting a hobby', async () => {
    (Hobby.findOneAndUpdate as jest.Mock).mockResolvedValue({ _id: '507f1f77bcf86cd799439011' });

    await service.softDelete('507f1f77bcf86cd799439011');

    expect(Hobby.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: '507f1f77bcf86cd799439011', isDeleted: false },
      { isDeleted: true },
      { new: true, runValidators: true },
    );
  });

  it('returns not found when a deleted hobby is requested', async () => {
    (Hobby.findOne as jest.Mock).mockReturnValue({
      populate: jest.fn().mockResolvedValue(null),
    });

    await expect(service.getById('507f1f77bcf86cd799439011')).rejects.toMatchObject({
      statusCode: 404,
      code: 'HOBBY_NOT_FOUND',
    } satisfies Partial<AppError>);
    expect(Hobby.findOne).toHaveBeenCalledWith({
      _id: '507f1f77bcf86cd799439011',
      isDeleted: false,
    });
  });

  it('does not update a deleted hobby', async () => {
    (Category.exists as jest.Mock).mockResolvedValue({ _id: '507f1f77bcf86cd799439012' });
    (Hobby.findOneAndUpdate as jest.Mock).mockReturnValue({
      populate: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.update('507f1f77bcf86cd799439011', { name: 'Updated name' }),
    ).rejects.toMatchObject({ code: 'HOBBY_NOT_FOUND' });
    expect(Hobby.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: '507f1f77bcf86cd799439011', isDeleted: false },
      { name: 'Updated name', slug: 'updated-name' },
      { new: true, runValidators: true },
    );
  });

  it('rejects creation for an unknown category', async () => {
    (Category.exists as jest.Mock).mockResolvedValue(null);

    await expect(
      service.create({
        name: 'Bouldering',
        description: 'Indoor climbing',
        category: '507f1f77bcf86cd799439011',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CATEGORY' });
    expect(Hobby.create).not.toHaveBeenCalled();
  });
});
