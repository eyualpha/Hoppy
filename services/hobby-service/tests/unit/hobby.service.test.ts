import { Category } from '../../src/models/Category';
import { Hobby } from '../../src/models/Hobby';
import { ProcessedReviewEvent } from '../../src/models/ProcessedReviewEvent';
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
    findByIdAndUpdate: jest.fn(),
  },
}));
jest.mock('../../src/models/ProcessedReviewEvent', () => ({
  ProcessedReviewEvent: {
    findOne: jest.fn(),
    create: jest.fn(),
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

  describe('applyReviewPopularity', () => {
    const eventId = '123e4567-e89b-12d3-a456-426614174000';
    const targetHobbyId = '507f1f77bcf86cd799439011';

    it('increments popularity using rating-times-two rule and records processed event', async () => {
      (ProcessedReviewEvent.findOne as jest.Mock).mockResolvedValue(null);
      (Hobby.findOne as jest.Mock).mockResolvedValue({
        _id: targetHobbyId,
        name: 'Bouldering',
        popularity: 50,
      });
      (Hobby.findByIdAndUpdate as jest.Mock).mockResolvedValue({
        _id: targetHobbyId,
        popularity: 60,
      });

      // Rating = 5 -> Increment = 10 (rating * 2)
      const result = await service.applyReviewPopularity({
        eventId,
        targetId: targetHobbyId,
        rating: 5,
        eventTimestamp: new Date(),
      });

      expect(result.updated).toBe(true);
      expect(result.increment).toBe(10);
      expect(Hobby.findByIdAndUpdate).toHaveBeenCalledWith(
        targetHobbyId,
        { $inc: { popularity: 10 } },
        { new: true },
      );
      expect(ProcessedReviewEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId,
          targetId: targetHobbyId,
          rating: 5,
          popularityIncrement: 10,
        }),
      );
    });

    it('prevents double-counting when the review eventId was already processed', async () => {
      (ProcessedReviewEvent.findOne as jest.Mock).mockResolvedValue({
        eventId,
        targetId: targetHobbyId,
      });

      const result = await service.applyReviewPopularity({
        eventId,
        targetId: targetHobbyId,
        rating: 5,
        eventTimestamp: new Date(),
      });

      expect(result.updated).toBe(false);
      expect(result.reason).toBe('DUPLICATE_EVENT');
      expect(Hobby.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('returns TARGET_NOT_FOUND when hobby does not exist', async () => {
      (ProcessedReviewEvent.findOne as jest.Mock).mockResolvedValue(null);
      (Hobby.findOne as jest.Mock).mockResolvedValue(null);

      const result = await service.applyReviewPopularity({
        eventId,
        targetId: targetHobbyId,
        rating: 3,
        eventTimestamp: new Date(),
      });

      expect(result.updated).toBe(false);
      expect(result.reason).toBe('TARGET_NOT_FOUND');
      expect(Hobby.findByIdAndUpdate).not.toHaveBeenCalled();
    });
  });
});
