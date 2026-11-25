'use client';

import * as React from 'react';
import Link from 'next/link';
import { Calendar, Filter, MapPin, Plus, Search, SlidersHorizontal, Users } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

interface MockEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  date: string;
  time: string;
  location: string;
  distanceKm: number;
  maxAttendees: number;
  currentAttendees: number;
  host: string;
  status: 'PUBLISHED' | 'CANCELLED';
}

const SAMPLE_EVENTS: MockEvent[] = [
  {
    id: 'evt-1',
    title: 'Weekend Bouldering & Espresso Meetup',
    description:
      'All climbing levels welcome. V1-V6 problems at Dogpatch, followed by artisanal espresso.',
    category: 'Climbing',
    date: 'Sat, Dec 5',
    time: '10:00 AM',
    location: 'Dogpatch Boulders, SF',
    distanceKm: 1.8,
    maxAttendees: 15,
    currentAttendees: 12,
    host: 'alex_climber',
    status: 'PUBLISHED',
  },
  {
    id: 'evt-2',
    title: 'Golden Hour Sunset Photowalk',
    description: 'Golden Gate bridge overlook shoot. Bring mirrorless, DSLR or 35mm film cameras.',
    category: 'Photography',
    date: 'Sun, Dec 6',
    time: '4:30 PM',
    location: 'Presidio Overlook, SF',
    distanceKm: 3.4,
    maxAttendees: 20,
    currentAttendees: 18,
    host: 'elena_photo',
    status: 'PUBLISHED',
  },
  {
    id: 'evt-3',
    title: 'Wheel Throwing Ceramics Workshop',
    description: 'Intensive pottery wheel session. Centering 2lbs clay, opening, and shaping mugs.',
    category: 'Pottery',
    date: 'Tue, Dec 8',
    time: '6:00 PM',
    location: 'Clayworks Studio, SF',
    distanceKm: 2.1,
    maxAttendees: 8,
    currentAttendees: 8,
    host: 'pottery_sarah',
    status: 'PUBLISHED',
  },
  {
    id: 'evt-4',
    title: 'Sourdough Bread Scoring & Fermentation',
    description:
      'Learn banneton shaping, decorative razor lame scoring, and high-hydration dough fermentation.',
    category: 'Baking',
    date: 'Thu, Dec 10',
    time: '5:30 PM',
    location: 'Mission Community Kitchen, SF',
    distanceKm: 2.9,
    maxAttendees: 10,
    currentAttendees: 7,
    host: 'marcus_bakes',
    status: 'PUBLISHED',
  },
  {
    id: 'evt-5',
    title: 'Twin Peaks Trail Run & Intervals',
    description:
      '5km technical trail run up Twin Peaks. Elevation gain + stretching and hydration.',
    category: 'Running',
    date: 'Sat, Dec 12',
    time: '8:30 AM',
    location: 'Twin Peaks Trailhead, SF',
    distanceKm: 4.2,
    maxAttendees: 25,
    currentAttendees: 14,
    host: 'run_jordan',
    status: 'PUBLISHED',
  },
];

export default function EventsPage() {
  const [search, setSearch] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState<string>('All');
  const [openSpotsOnly, setOpenSpotsOnly] = React.useState(false);

  const categories = ['All', 'Climbing', 'Photography', 'Pottery', 'Baking', 'Running'];

  const filteredEvents = SAMPLE_EVENTS.filter((evt) => {
    const matchesSearch =
      evt.title.toLowerCase().includes(search.toLowerCase()) ||
      evt.description.toLowerCase().includes(search.toLowerCase()) ||
      evt.location.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || evt.category === selectedCategory;
    const matchesSpots = !openSpotsOnly || evt.currentAttendees < evt.maxAttendees;
    return matchesSearch && matchesCategory && matchesSpots;
  });

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-800 pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Explore Events</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Discover community hobby gatherings with guaranteed ACID capacity ceilings
          </p>
        </div>

        <Link href="/events/create">
          <Button className="h-9 space-x-1.5 bg-green-600 px-4 text-xs font-semibold text-white hover:bg-green-700">
            <Plus className="h-4 w-4" />
            <span>Host New Event</span>
          </Button>
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="my-6 flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <Input
            placeholder="Search by title, location or keyword..."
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

        {/* Open Spots Only Toggle */}
        <div className="flex items-center space-x-2 sm:border-l sm:border-zinc-800 sm:pl-4">
          <button
            onClick={() => setOpenSpotsOnly(!openSpotsOnly)}
            className={`rounded border px-2.5 py-1 text-xs transition-colors ${
              openSpotsOnly
                ? 'border-green-600 bg-green-950 text-green-400'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Open Spots Only
          </button>
        </div>
      </div>

      {/* Main Content: Split Grid / Map Representation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Cols: Events Feed */}
        <div className="space-y-4 lg:col-span-2">
          {filteredEvents.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-12 text-center">
              <Calendar className="mx-auto h-8 w-8 text-zinc-600" />
              <p className="mt-3 text-sm font-semibold text-zinc-300">
                No events match your search criteria.
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Try clearing your filters or search for another hobby.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('All');
                  setOpenSpotsOnly(false);
                }}
                className="mt-4 text-xs"
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            filteredEvents.map((evt) => {
              const spotsLeft = evt.maxAttendees - evt.currentAttendees;
              const isFull = spotsLeft <= 0;
              const capacityPercent = (evt.currentAttendees / evt.maxAttendees) * 100;

              return (
                <Card key={evt.id} className="transition-colors hover:border-zinc-700">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Badge variant="secondary" className="text-[11px]">
                          {evt.category}
                        </Badge>
                        <span className="text-xs text-zinc-400">
                          {evt.date} • {evt.time}
                        </span>
                      </div>
                      <span className="flex items-center text-xs text-zinc-400">
                        <MapPin className="mr-1 h-3 w-3 text-green-400" />
                        {evt.distanceKm} km away
                      </span>
                    </div>

                    <Link href={`/events/${evt.id}`}>
                      <CardTitle className="mt-2 text-lg hover:text-green-400 transition-colors">
                        {evt.title}
                      </CardTitle>
                    </Link>
                    <CardDescription>{evt.description}</CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {/* Capacity Progress Bar */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-400">
                          {evt.currentAttendees} / {evt.maxAttendees} attendees
                        </span>
                        {isFull ? (
                          <span className="font-semibold text-red-400">Capacity Full</span>
                        ) : (
                          <span className="font-semibold text-green-400">
                            {spotsLeft} spot{spotsLeft === 1 ? '' : 's'} left
                          </span>
                        )}
                      </div>
                      <Progress
                        value={capacityPercent}
                        indicatorColor={isFull ? 'bg-red-500' : 'bg-green-500'}
                      />
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                      <span className="text-xs text-zinc-500">
                        Hosted by <span className="text-zinc-300">@{evt.host}</span>
                      </span>
                      <div className="flex space-x-2">
                        <Link href={`/events/${evt.id}`}>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 border-zinc-800 text-xs"
                          >
                            Details
                          </Button>
                        </Link>
                        <Link href={`/events/${evt.id}`}>
                          <Button
                            size="sm"
                            disabled={isFull}
                            className={`h-8 text-xs font-semibold ${
                              isFull
                                ? 'bg-zinc-800 text-zinc-500'
                                : 'bg-green-600 text-white hover:bg-green-700'
                            }`}
                          >
                            {isFull ? 'Sold Out' : 'RSVP Going'}
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        {/* Right 1 Col: Interactive Geospatial Mini-Map / Location Panel */}
        <div className="space-y-4">
          <div className="sticky top-20 rounded-lg border border-zinc-800 bg-zinc-950 p-4">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center space-x-2">
                <MapPin className="h-4 w-4 text-green-500" />
                <h3 className="text-sm font-semibold text-white">Geospatial Discovery</h3>
              </div>
              <Badge variant="outline" className="border-zinc-800 text-[10px] text-zinc-400">
                Composite B-Tree Index
              </Badge>
            </div>

            {/* Map Canvas Placeholder (Monochrome Minimalist) */}
            <div className="relative flex h-72 w-full flex-col items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/90 text-center">
              <div className="space-y-2 px-6">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-green-800/80 bg-green-950 text-green-400">
                  <MapPin className="h-5 w-5" />
                </div>
                <p className="text-xs font-semibold text-zinc-200">Interactive Vector Map View</p>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  PostgreSQL composite index scans 100k events in &lt;4ms. Map markers highlight
                  active clusters.
                </p>
              </div>

              {/* Pin indicators */}
              <div className="absolute bottom-3 left-3 flex items-center space-x-1.5 text-[11px] text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-green-500" />
                <span>Active Event</span>
              </div>
              <div className="absolute bottom-3 right-3 flex items-center space-x-1.5 text-[11px] text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                <span>Capacity Full</span>
              </div>
            </div>

            {/* Quick Location Settings */}
            <div className="mt-4 space-y-2 border-t border-zinc-900 pt-3 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Center:</span>
                <span className="font-mono text-zinc-200">San Francisco, CA</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Default Radius:</span>
                <span className="font-mono text-zinc-200">25 km</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
