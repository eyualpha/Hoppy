import request from 'supertest';

import app from '../../src/app';
import { config } from '../../src/config';
import { Category } from '../../src/models/Category';
import { Hobby } from '../../src/models/Hobby';

jest.mock('../../src/models/Category', () => ({
  Category: {
    find: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findOneAndUpdate: jest.fn(),
    deleteOne: jest.fn(),
    countDocuments: jest.fn(),
    exists: jest.fn(),
  },
}));

jest.mock('../../src/models/Hobby', () => ({
  DIFFICULTY_LEVELS: ['beginner', 'intermediate', 'advanced'],
  Hobby: {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    findOneAndUpdate: jest.fn(),
    countDocuments: jest.fn(),
    exists: jest.fn(),
  },
}));

describe('Hobby and Category Routes Integration Tests', () => {
  const internalKey = config.internalServiceKey || 'test-internal-secret-key-change-in-production';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Category Routes (/api/categories)', () => {
    it('GET /api/categories lists categories', async () => {
      const mockCategories = [{ _id: '507f1f77bcf86cd799439011', name: 'Sports', slug: 'sports' }];
      (Category.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue(mockCategories),
      });

      const res = await request(app).get('/api/categories');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
    });

    it('GET /api/categories/:id returns category by id', async () => {
      const mockCategory = {
        _id: '507f1f77bcf86cd799439011',
        name: 'Sports',
        slug: 'sports',
        toObject: () => ({ _id: '507f1f77bcf86cd799439011', name: 'Sports', slug: 'sports' }),
      };
      (Category.findById as jest.Mock).mockResolvedValue(mockCategory);
      (Category.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue([]),
      });

      const res = await request(app).get('/api/categories/507f1f77bcf86cd799439011');
      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Sports');
    });

    it('POST /api/categories creates category when internal key is provided', async () => {
      const newCat = {
        name: 'Outdoor Activities',
        description: 'Nature and wilderness',
      };
      (Category.findOne as jest.Mock).mockResolvedValue(null);
      (Category.create as jest.Mock).mockResolvedValue({
        _id: '507f1f77bcf86cd799439012',
        ...newCat,
        slug: 'outdoor-activities',
        toObject: () => ({
          _id: '507f1f77bcf86cd799439012',
          ...newCat,
          slug: 'outdoor-activities',
        }),
      });

      const res = await request(app)
        .post('/api/categories')
        .set('x-internal-service-key', internalKey)
        .send(newCat);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Outdoor Activities');
    });

    it('PATCH /api/categories/:id updates category', async () => {
      const existing = {
        _id: '507f1f77bcf86cd799439011',
        name: 'Outdoor',
      };
      (Category.findById as jest.Mock).mockResolvedValue(existing);
      (Category.findByIdAndUpdate as jest.Mock).mockResolvedValue({
        _id: '507f1f77bcf86cd799439011',
        name: 'Outdoor Adventures',
        slug: 'outdoor-adventures',
      });

      const res = await request(app)
        .patch('/api/categories/507f1f77bcf86cd799439011')
        .set('x-internal-service-key', internalKey)
        .send({ name: 'Outdoor Adventures' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('DELETE /api/categories/:id removes category if childless', async () => {
      const existing = {
        _id: '507f1f77bcf86cd799439011',
      };
      (Category.findById as jest.Mock).mockResolvedValue(existing);
      (Category.exists as jest.Mock).mockResolvedValue(false);
      (Hobby.exists as jest.Mock).mockResolvedValue(false);
      (Category.deleteOne as jest.Mock).mockResolvedValue({ deletedCount: 1 });

      const res = await request(app)
        .delete('/api/categories/507f1f77bcf86cd799439011')
        .set('x-internal-service-key', internalKey);

      expect(res.status).toBe(200);
      expect(res.body.data.deleted).toBe(true);
    });
  });

  describe('Hobby Routes (/api/hobbies)', () => {
    it('GET /api/hobbies lists hobbies with pagination', async () => {
      const mockHobby = {
        _id: '507f1f77bcf86cd799439020',
        name: 'Rock Climbing',
        slug: 'rock-climbing',
        category: '507f1f77bcf86cd799439011',
        popularity: 10,
        averageRating: 4.5,
        reviewCount: 3,
        deletedAt: null,
      };

      (Hobby.find as jest.Mock).mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([mockHobby]),
      });
      (Hobby.countDocuments as jest.Mock).mockResolvedValue(1);

      const res = await request(app).get('/api/hobbies?page=1&limit=10');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.pagination.total).toBe(1);
    });

    it('GET /api/hobbies/:id returns single hobby', async () => {
      const mockHobby = {
        _id: '507f1f77bcf86cd799439020',
        name: 'Rock Climbing',
        slug: 'rock-climbing',
        popularity: 10,
        toObject: () => ({ _id: '507f1f77bcf86cd799439020', name: 'Rock Climbing' }),
      };
      (Hobby.findOne as jest.Mock).mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockHobby),
      });

      const res = await request(app).get('/api/hobbies/507f1f77bcf86cd799439020');
      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Rock Climbing');
    });

    it('POST /api/hobbies creates new hobby', async () => {
      (Category.exists as jest.Mock).mockResolvedValue(true);
      (Hobby.findOne as jest.Mock).mockResolvedValue(null);
      const createdObj = {
        _id: '507f1f77bcf86cd799439020',
        name: 'Bouldering',
        slug: 'bouldering',
        category: '507f1f77bcf86cd799439011',
        description: 'Short climbing problems without ropes',
        difficulty: 'intermediate',
        tags: ['climbing', 'sports'],
      };
      (Hobby.create as jest.Mock).mockResolvedValue({
        ...createdObj,
        populate: jest.fn().mockResolvedValue(createdObj),
      });

      const res = await request(app)
        .post('/api/hobbies')
        .set('x-internal-service-key', internalKey)
        .send({
          name: 'Bouldering',
          category: '507f1f77bcf86cd799439011',
          description: 'Short climbing problems without ropes',
          difficulty: 'intermediate',
          tags: ['climbing', 'sports'],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Bouldering');
    });

    it('PATCH /api/hobbies/:id updates existing hobby', async () => {
      (Category.exists as jest.Mock).mockResolvedValue(true);
      (Hobby.findOne as jest.Mock).mockResolvedValue(null);
      const updatedObj = {
        _id: '507f1f77bcf86cd799439020',
        name: 'Bouldering Advanced',
        slug: 'bouldering-advanced',
      };
      (Hobby.findOneAndUpdate as jest.Mock).mockReturnValue({
        populate: jest.fn().mockResolvedValue(updatedObj),
      });

      const res = await request(app)
        .patch('/api/hobbies/507f1f77bcf86cd799439020')
        .set('x-internal-service-key', internalKey)
        .send({ name: 'Bouldering Advanced' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('DELETE /api/hobbies/:id soft deletes hobby', async () => {
      (Hobby.findOneAndUpdate as jest.Mock).mockResolvedValue({
        _id: '507f1f77bcf86cd799439020',
        deletedAt: new Date(),
      });

      const res = await request(app)
        .delete('/api/hobbies/507f1f77bcf86cd799439020')
        .set('x-internal-service-key', internalKey);

      expect(res.status).toBe(200);
      expect(res.body.data.deleted).toBe(true);
    });

    it('rejects mutation when x-internal-service-key is invalid', async () => {
      const res = await request(app)
        .post('/api/hobbies')
        .set('x-internal-service-key', 'wrong-key')
        .send({ name: 'Invalid' });

      expect(res.status).toBe(403);
    });
  });
});
