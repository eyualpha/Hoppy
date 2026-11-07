import { Category } from '../../src/models/Category';
import { Hobby } from '../../src/models/Hobby';

describe('catalog schemas', () => {
  it('stores timestamps and enforces case-insensitive unique names and unique slugs', () => {
    expect(Category.schema.options.timestamps).toBe(true);
    expect(Hobby.schema.options.timestamps).toBe(true);

    for (const schema of [Category.schema, Hobby.schema]) {
      const indexes = schema.indexes();
      expect(indexes).toContainEqual([
        { name: 1 },
        { unique: true, collation: { locale: 'en', strength: 2 } },
      ]);
      expect(indexes).toContainEqual([{ slug: 1 }, { unique: true }]);
    }
  });

  it('allows root categories and requires hobbies to reference a category', () => {
    expect(Category.schema.path('parentCategory').options.default).toBeNull();
    expect(Hobby.schema.path('category').options.required).toBe(true);
  });
});
