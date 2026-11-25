'use client';

import * as React from 'react';
import Link from 'next/link';
import { Compass, Filter, Layers, Search, Sparkles, Star, Users } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

interface MockHobby {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  averageRating: number;
  reviewCount: number;
  activeEventsCount: number;
  popularityScore: number;
}

const SAMPLE_HOBBIES: MockHobby[] = [
  {
    id: 'h-1',
    name: 'Bouldering & Rock Climbing',
    category: 'Sports & Outdoors',
    description:
      'Indoor climbing gyms, outdoor boulder problems, dynamic movements, and grip training.',
    tags: ['fitness', 'climbing', 'sports', 'adventure'],
    averageRating: 4.9,
    reviewCount: 38,
    activeEventsCount: 8,
    popularityScore: 98,
  },
  {
    id: 'h-2',
    name: 'Landscape Photography',
    category: 'Creative Arts',
    description:
      'Golden hour captures, long exposure seascapes, composition techniques, and manual shooting.',
    tags: ['photography', 'camera', 'visual', 'creative'],
    averageRating: 4.8,
    reviewCount: 29,
    activeEventsCount: 5,
    popularityScore: 92,
  },
  {
    id: 'h-3',
    name: 'Pottery & Ceramics',
    category: 'Crafts',
    description: 'Hand building, wheel throwing, glazing chemistry, and ceramic mug sculpting.',
    tags: ['crafts', 'pottery', 'sculpture', 'mindfulness'],
    averageRating: 4.7,
    reviewCount: 19,
    activeEventsCount: 4,
    popularityScore: 88,
  },
  {
    id: 'h-4',
    name: 'Artisan Bread Baking',
    category: 'Culinary Arts',
    description:
      'Wild sourdough starter fermentation, Dutch oven artisan loaves, and high-hydration doughs.',
    tags: ['culinary', 'baking', 'fermentation', 'food'],
    averageRating: 4.9,
    reviewCount: 44,
    activeEventsCount: 6,
    popularityScore: 95,
  },
  {
    id: 'h-5',
    name: 'Trail Running',
    category: 'Sports & Outdoors',
    description:
      'Off-road wilderness running, trail marathon conditioning, and hill repeat workouts.',
    tags: ['running', 'endurance', 'fitness', 'nature'],
    averageRating: 4.6,
    reviewCount: 22,
    activeEventsCount: 4,
    popularityScore: 84,
  },
  {
    id: 'h-6',
    name: 'Tabletop Strategy Games',
    category: 'Social & Strategy',
    description:
      'Eurogames, deck builders, social deduction, and cooperative campaign board gaming.',
    tags: ['gaming', 'strategy', 'social', 'indoor'],
    averageRating: 4.8,
    reviewCount: 31,
    activeEventsCount: 7,
    popularityScore: 90,
  },
];

export default function HobbiesPage() {
  const [search, setSearch] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState<string>('All');

  const categories = [
    'All',
    'Sports & Outdoors',
    'Creative Arts',
    'Crafts',
    'Culinary Arts',
    'Social & Strategy',
  ];

  const filteredHobbies = SAMPLE_HOBBIES.filter((h) => {
    const matchesSearch =
      h.name.toLowerCase().includes(search.toLowerCase()) ||
      h.description.toLowerCase().includes(search.toLowerCase()) ||
      h.tags.some((t) => t.toLowerCase().includes(search.toLowerCase()));
    const matchesCategory = selectedCategory === 'All' || h.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-800 pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Hobby Directory</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Browse hierarchical hobby taxonomies and community rating scores from MongoDB
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="my-6 flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <Input
            placeholder="Search hobbies by name, tag, or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-xs"
          />
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedCategory === cat
                  ? 'border border-green-700 bg-green-950 text-green-300'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Hobbies Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredHobbies.map((h) => (
          <Card key={h.id} className="flex flex-col justify-between hover:border-zinc-700">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <Badge variant="secondary" className="text-[11px]">
                  {h.category}
                </Badge>
                <div className="flex items-center space-x-1 text-xs font-semibold text-yellow-400">
                  <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                  <span>{h.averageRating.toFixed(1)}</span>
                  <span className="text-[10px] text-zinc-500">({h.reviewCount})</span>
                </div>
              </div>

              <CardTitle className="mt-2 text-lg text-white">{h.name}</CardTitle>
              <CardDescription>{h.description}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Tags Cloud */}
              <div className="flex flex-wrap gap-1">
                {h.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400"
                  >
                    #{tag}
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                <span className="text-xs text-green-400 font-medium">
                  {h.activeEventsCount} active events
                </span>
                <Link href={`/events?category=${encodeURIComponent(h.name)}`}>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 border-zinc-800 text-xs hover:text-white"
                  >
                    Explore Events →
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
