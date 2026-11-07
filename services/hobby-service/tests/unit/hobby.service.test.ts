import { Category } from '../../src/models/Category';
import { Hobby } from '../../src/models/Hobby';
import { AppError } from '../../src/services/app-error';
import { HobbyService } from '../../src/services/hobby.service';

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

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('excludes deleted hobbies from list queries', async () => {
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([]),
    };
    (Hobby.find as jest.Mock).mockReturnValue(query);
    (Hobby.countDocuments as jest.Mock).mockResolvedValue(0);

    const result = await service.list({
      page: 1,
      limit: 10,
    });

    expect(Hobby.find).toHaveBeenCalledWith({ isDeleted: false });
    expect(result.pagination.total).toBe(0);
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
