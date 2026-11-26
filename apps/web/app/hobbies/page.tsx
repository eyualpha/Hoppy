'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Layers, Search, Star } from 'lucide-react';

import { Category, hobbiesApi, Hobby, PaginationMeta } from '@/lib/api/hoppy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function HobbiesPage() {
  const [hobbies, setHobbies] = React.useState<Hobby[]>([]);
  const [categories, setCategories] = React.useState<Category[]>([]);
  const [pagination, setPagination] = React.useState<PaginationMeta>({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = React.useState(true);

  const [search, setSearch] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState<string>('ALL');
  const [difficulty, setDifficulty] = React.useState<
    'all' | 'beginner' | 'intermediate' | 'advanced'
  >('all');
  const [selectedTag, setSelectedTag] = React.useState<string>('');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    hobbiesApi
      .listCategories()
      .then((cats) => setCategories(cats))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const res = await hobbiesApi.list({
          search: search || undefined,
          category: selectedCategory !== 'ALL' ? selectedCategory : undefined,
          difficulty: difficulty !== 'all' ? difficulty : undefined,
          tag: selectedTag || undefined,
          page,
          limit: 12,
        });
        if (!active) return;
        setHobbies(res.items || []);
        if (res.pagination) setPagination(res.pagination);
      } finally {
        if (active) setLoading(false);
      }
    }
    const timer = setTimeout(load, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, selectedCategory, difficulty, selectedTag, page]);

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-800 pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Hobby Directory</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Browse hierarchical hobby taxonomies ({pagination.total} hobbies across{' '}
            {categories.length} categories in MongoDB)
          </p>
        </div>
        {selectedTag && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedTag('');
              setPage(1);
            }}
            className="w-fit border-green-700 bg-green-950 text-xs text-green-300"
          >
            Filtering Tag: #{selectedTag} ✕
          </Button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="my-6 space-y-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <Input
              placeholder="Search hobbies by name, tag, or description..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9 text-xs"
            />
          </div>

          {/* Difficulty Filter */}
          <div className="flex items-center space-x-1">
            {(['all', 'beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => {
                  setDifficulty(lvl);
                  setPage(1);
                }}
                className={`rounded border px-2.5 py-1.5 text-[11px] capitalize transition-colors ${
                  difficulty === lvl
                    ? 'border-green-600 bg-green-950 text-green-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap gap-1.5 border-t border-zinc-900 pt-3">
          <button
            onClick={() => {
              setSelectedCategory('ALL');
              setPage(1);
            }}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              selectedCategory === 'ALL'
                ? 'border border-green-700 bg-green-950 text-green-300'
                : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat._id}
              onClick={() => {
                setSelectedCategory(cat._id);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                selectedCategory === cat._id
                  ? 'border border-green-700 bg-green-950 text-green-300'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Hobbies Grid */}
      {loading ? (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-12 text-center text-xs text-zinc-500">
          Loading hobby catalog from MongoDB...
        </div>
      ) : hobbies.length === 0 ? (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-12 text-center">
          <Layers className="mx-auto h-8 w-8 text-zinc-600" />
          <p className="mt-3 text-sm font-semibold text-zinc-300">No hobbies match your filters.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch('');
              setSelectedCategory('ALL');
              setDifficulty('all');
              setSelectedTag('');
              setPage(1);
            }}
            className="mt-4 text-xs"
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {hobbies.map((h) => {
              const catName =
                typeof h.category === 'object' && h.category !== null
                  ? h.category.name
                  : 'Hobby';
              return (
                <Card key={h._id} className="flex flex-col justify-between hover:border-zinc-700">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <Badge variant="secondary" className="text-[11px]">
                        {catName}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="border-zinc-800 font-mono text-[10px] uppercase text-zinc-300"
                      >
                        {h.difficulty}
                      </Badge>
                    </div>

                    <Link href={`/hobbies/${h._id}`}>
                      <CardTitle className="mt-2 text-lg text-white hover:text-green-400 transition-colors">
                        {h.name}
                      </CardTitle>
                    </Link>
                    <CardDescription>{h.description}</CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-1">
                      {h.tags.map((tag) => (
                        <button
                          key={tag}
                          onClick={() => {
                            setSelectedTag(tag);
                            setPage(1);
                          }}
                          className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400 hover:border-green-700 hover:text-green-400"
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                      <span className="flex items-center space-x-1 text-xs text-zinc-400">
                        <Star className="h-3.5 w-3.5 fill-green-500 text-green-500" />
                        <span>Ratings & Reviews</span>
                      </span>
                      <Link href={`/hobbies/${h._id}`}>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 border-zinc-800 text-xs hover:border-green-700 hover:text-green-400"
                        >
                          Open & Rate →
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-zinc-800 pt-4 text-xs text-zinc-400">
              <span>
                Page <span className="font-mono text-white">{pagination.page}</span> of{' '}
                <span className="font-mono text-white">{pagination.totalPages}</span>
              </span>
              <div className="flex space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 border-zinc-800 text-xs"
                >
                  <ChevronLeft className="mr-1 h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="h-8 border-zinc-800 text-xs"
                >
                  Next
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
