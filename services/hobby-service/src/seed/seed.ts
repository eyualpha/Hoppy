import mongoose, { Types } from 'mongoose';

import { config } from '../config';
import { Category } from '../models/Category';
import { Hobby } from '../models/Hobby';

interface SeedCategory {
  name: string;
  slug: string;
  icon: string;
  description: string;
  parentSlug?: string;
}

interface SeedHobby {
  name: string;
  slug: string;
  description: string;
  categorySlug: string;
  tags: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
}

export const seedCategories: SeedCategory[] = [
  {
    name: 'Outdoors & Adventure',
    slug: 'outdoors',
    icon: 'mountain',
    description: 'Outdoor recreation and adventure activities.',
  },
  {
    name: 'Climbing',
    slug: 'climbing',
    icon: 'mountain',
    description: 'Indoor and outdoor climbing disciplines.',
    parentSlug: 'outdoors',
  },
  {
    name: 'Creative Arts',
    slug: 'creative-arts',
    icon: 'palette',
    description: 'Visual arts and creative expression.',
  },
  {
    name: 'Crafts',
    slug: 'crafts',
    icon: 'scissors',
    description: 'Hands-on crafts and making.',
    parentSlug: 'creative-arts',
  },
  {
    name: 'Technology & Tinkering',
    slug: 'technology',
    icon: 'cpu',
    description: 'Technology, engineering, and making.',
  },
  {
    name: 'Mind & Body',
    slug: 'mind-body',
    icon: 'heart',
    description: 'Practices for movement and wellbeing.',
  },
  {
    name: 'Food & Drink',
    slug: 'food-drink',
    icon: 'utensils',
    description: 'Cooking, baking, and drinks.',
  },
  {
    name: 'Sports & Games',
    slug: 'sports-games',
    icon: 'trophy',
    description: 'Sports and recreational games.',
  },
];

export const seedHobbies: SeedHobby[] = [
  {
    name: 'Bouldering',
    slug: 'bouldering',
    description: 'Indoor and outdoor rock climbing on short walls without ropes.',
    categorySlug: 'climbing',
    tags: ['climbing', 'fitness', 'grip'],
    difficulty: 'intermediate',
  },
  {
    name: 'Birdwatching',
    slug: 'birdwatching',
    description: 'Observing birds in their natural habitats with binoculars and notebooks.',
    categorySlug: 'outdoors',
    tags: ['nature', 'wildlife', 'mindfulness'],
    difficulty: 'beginner',
  },
  {
    name: 'Trail Running',
    slug: 'trail-running',
    description: 'Running on off-road paths, mountain terrain, and forest trails.',
    categorySlug: 'outdoors',
    tags: ['running', 'cardio', 'nature'],
    difficulty: 'intermediate',
  },
  {
    name: 'Urban Kayaking',
    slug: 'urban-kayaking',
    description: 'Paddling waterways and canals through city routes.',
    categorySlug: 'outdoors',
    tags: ['water', 'kayak', 'paddle'],
    difficulty: 'beginner',
  },
  {
    name: 'Rock Climbing',
    slug: 'rock-climbing',
    description: 'Climbing natural rock faces using ropes and protective equipment.',
    categorySlug: 'climbing',
    tags: ['climbing', 'strength', 'outdoors'],
    difficulty: 'advanced',
  },
  {
    name: 'Backpacking',
    slug: 'backpacking',
    description: 'Multi-day hiking trips carrying camping gear and supplies.',
    categorySlug: 'outdoors',
    tags: ['hiking', 'camping', 'nature'],
    difficulty: 'intermediate',
  },
  {
    name: 'Landscape Photography',
    slug: 'landscape-photography',
    description: 'Capturing natural scenery and outdoor environments with a camera.',
    categorySlug: 'outdoors',
    tags: ['photography', 'nature', 'creative'],
    difficulty: 'beginner',
  },
  {
    name: 'Pottery & Ceramics',
    slug: 'pottery-ceramics',
    description: 'Hand-building and wheel-throwing clay objects and vessels.',
    categorySlug: 'crafts',
    tags: ['clay', 'craft', 'art'],
    difficulty: 'intermediate',
  },
  {
    name: 'Film Photography',
    slug: 'film-photography',
    description: 'Shooting and developing analog photographic film.',
    categorySlug: 'creative-arts',
    tags: ['cameras', 'darkroom', 'visuals'],
    difficulty: 'intermediate',
  },
  {
    name: 'Digital Illustration',
    slug: 'digital-illustration',
    description: 'Drawing and painting characters and environments digitally.',
    categorySlug: 'creative-arts',
    tags: ['drawing', 'digital', 'design'],
    difficulty: 'beginner',
  },
  {
    name: 'Watercolor Painting',
    slug: 'watercolor-painting',
    description: 'Painting with transparent water-based pigments on paper.',
    categorySlug: 'creative-arts',
    tags: ['painting', 'art', 'drawing'],
    difficulty: 'beginner',
  },
  {
    name: 'Knitting',
    slug: 'knitting',
    description: 'Creating fabric and garments by interlocking yarn stitches.',
    categorySlug: 'crafts',
    tags: ['yarn', 'textile', 'handmade'],
    difficulty: 'beginner',
  },
  {
    name: 'Woodworking',
    slug: 'woodworking',
    description: 'Designing and building useful objects from wood.',
    categorySlug: 'crafts',
    tags: ['wood', 'tools', 'making'],
    difficulty: 'intermediate',
  },
  {
    name: 'FPV Drone Flying',
    slug: 'fpv-drone-flying',
    description: 'First-person-view drone piloting for acrobatic and cinematic flights.',
    categorySlug: 'technology',
    tags: ['drones', 'electronics', 'aviation'],
    difficulty: 'advanced',
  },
  {
    name: 'Home Electronics',
    slug: 'home-electronics',
    description: 'Building and repairing small electronic devices and circuits.',
    categorySlug: 'technology',
    tags: ['electronics', 'circuits', 'engineering'],
    difficulty: 'intermediate',
  },
  {
    name: 'Amateur Radio',
    slug: 'amateur-radio',
    description: 'Communicating over radio frequencies as a licensed hobbyist.',
    categorySlug: 'technology',
    tags: ['radio', 'communications', 'electronics'],
    difficulty: 'intermediate',
  },
  {
    name: '3D Printing',
    slug: '3d-printing',
    description: 'Designing and producing three-dimensional objects with a printer.',
    categorySlug: 'technology',
    tags: ['design', 'printing', 'making'],
    difficulty: 'beginner',
  },
  {
    name: 'Yoga',
    slug: 'yoga',
    description: 'Combining postures, breathing, and attention in a movement practice.',
    categorySlug: 'mind-body',
    tags: ['movement', 'flexibility', 'wellbeing'],
    difficulty: 'beginner',
  },
  {
    name: 'Tai Chi',
    slug: 'tai-chi',
    description: 'Practicing slow, flowing movements and balance exercises.',
    categorySlug: 'mind-body',
    tags: ['movement', 'balance', 'mindfulness'],
    difficulty: 'beginner',
  },
  {
    name: 'Distance Running',
    slug: 'distance-running',
    description: 'Training for sustained running over longer distances.',
    categorySlug: 'sports-games',
    tags: ['running', 'endurance', 'fitness'],
    difficulty: 'intermediate',
  },
  {
    name: 'Home Bartending & Mixology',
    slug: 'home-bartending-mixology',
    description: 'Crafting drinks, syrups, and infusions at home.',
    categorySlug: 'food-drink',
    tags: ['cocktails', 'drinks', 'flavors'],
    difficulty: 'beginner',
  },
  {
    name: 'Sourdough Baking',
    slug: 'sourdough-baking',
    description: 'Maintaining a starter and baking naturally leavened bread.',
    categorySlug: 'food-drink',
    tags: ['baking', 'bread', 'fermentation'],
    difficulty: 'intermediate',
  },
  {
    name: 'Vegetable Gardening',
    slug: 'vegetable-gardening',
    description: 'Growing vegetables and herbs in a garden or containers.',
    categorySlug: 'outdoors',
    tags: ['gardening', 'plants', 'food'],
    difficulty: 'beginner',
  },
  {
    name: 'Chess',
    slug: 'chess',
    description: 'Playing a strategy board game with distinct pieces and rules.',
    categorySlug: 'sports-games',
    tags: ['strategy', 'board-games', 'logic'],
    difficulty: 'intermediate',
  },
];

export async function runSeed(mongoUri: string = config.mongoUri): Promise<void> {
  await mongoose.connect(mongoUri);
  try {
    const categoriesBySlug = new Map<string, string>();
    for (const category of seedCategories) {
      const parentCategory = category.parentSlug
        ? categoriesBySlug.get(category.parentSlug)
        : null;
      if (category.parentSlug && !parentCategory) {
        throw new Error(`Seed parent category is missing: ${category.parentSlug}`);
      }

      const seededCategory = await Category.findOneAndUpdate(
        { slug: category.slug },
        {
          $setOnInsert: {
            name: category.name,
            slug: category.slug,
            icon: category.icon,
            description: category.description,
            parentCategory: parentCategory ? new Types.ObjectId(parentCategory) : null,
          },
        },
        { upsert: true, new: true, runValidators: true },
      );
      if (!seededCategory) {
        throw new Error(`Failed to create or load seed category: ${category.slug}`);
      }
      categoriesBySlug.set(category.slug, seededCategory.id);
    }

    for (const hobby of seedHobbies) {
      const categoryId = categoriesBySlug.get(hobby.categorySlug);
      if (!categoryId) {
        throw new Error(`Seed category is missing: ${hobby.categorySlug}`);
      }
      await Hobby.updateOne(
        { slug: hobby.slug },
        {
          $setOnInsert: {
            name: hobby.name,
            slug: hobby.slug,
            description: hobby.description,
            category: new Types.ObjectId(categoryId),
            tags: hobby.tags,
            difficulty: hobby.difficulty,
            popularity: 0,
            isDeleted: false,
          },
        },
        { upsert: true, runValidators: true },
      );
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  runSeed().then(
    () => {
      process.stdout.write(
        `Seeded ${seedHobbies.length} hobbies across ${seedCategories.length} categories.\n`,
      );
    },
    (error: unknown) => {
      process.stderr.write(
        `Hobby seed failed: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    },
  );
}
