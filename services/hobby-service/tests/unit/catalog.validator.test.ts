import {
  categoryCreateSchema,
  hobbyCreateSchema,
  hobbyListQuerySchema,
  slugify,
} from '../../src/validators/catalog.validator';
import { seedHobbies } from '../../src/seed/seed';

describe('catalog validators', () => {
  it('accepts a category with a nullable parent and rejects invalid object IDs', () => {
    expect(
      categoryCreateSchema.parse({
        name: ' Outdoors ',
        parentCategory: null,
      }),
    ).toEqual({ name: 'Outdoors', parentCategory: null });
    expect(() =>
      categoryCreateSchema.parse({
        name: 'Climbing',
        parentCategory: 'not-an-object-id',
      }),
    ).toThrow();
  });

  it('validates hobby category IDs and difficulty tiers', () => {
    expect(
      hobbyCreateSchema.parse({
        name: 'Bouldering',
        description: 'Indoor climbing',
        category: '507f1f77bcf86cd799439011',
        difficulty: 'intermediate',
        tags: [' Climbing ', 'fitness'],
      }),
    ).toMatchObject({ name: 'Bouldering', difficulty: 'intermediate' });

    expect(() =>
      hobbyCreateSchema.parse({
        name: 'Bouldering',
        description: 'Indoor climbing',
        category: 'bad-id',
        difficulty: 'expert',
      }),
    ).toThrow();
  });

  it('bounds pagination and normalizes generated slugs', () => {
    expect(hobbyListQuerySchema.parse({ page: '2', limit: '50' })).toMatchObject({
      page: 2,
      limit: 50,
    });
    expect(() => hobbyListQuerySchema.parse({ limit: '51' })).toThrow();
    expect(slugify('Pottery & Ceramics')).toBe('pottery-ceramics');
  });

  it('provides at least 20 seed hobbies with unique names and slugs', () => {
    expect(seedHobbies.length).toBeGreaterThanOrEqual(20);
    expect(new Set(seedHobbies.map((hobby) => hobby.name.toLowerCase())).size).toBe(
      seedHobbies.length,
    );
    expect(new Set(seedHobbies.map((hobby) => hobby.slug)).size).toBe(seedHobbies.length);
  });
});
