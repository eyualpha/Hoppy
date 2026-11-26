'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, LogIn } from 'lucide-react';

import { eventsApi, extractErrorMessage, hobbiesApi, Hobby } from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const CITY_COORDINATES = [
  { city: 'Seattle', address: '100 Yesler Way, Seattle, WA', lat: 47.6062, lng: -122.3321 },
  { city: 'San Francisco', address: '2570 3rd St, San Francisco, CA', lat: 37.7584, lng: -122.3882 },
  { city: 'New York', address: '350 5th Ave, New York, NY', lat: 40.7484, lng: -73.9857 },
];

function CreateEventForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedHobbyId = searchParams.get('hobbyId') || '';
  const { isAuthenticated, isLoading: authLoading } = useAuthStore();

  const [hobbies, setHobbies] = React.useState<Hobby[]>([]);
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [hobbyId, setHobbyId] = React.useState(preselectedHobbyId);
  const [city, setCity] = React.useState('Seattle');
  const [address, setAddress] = React.useState('100 Yesler Way, Seattle, WA');
  const [latitude, setLatitude] = React.useState(47.6062);
  const [longitude, setLongitude] = React.useState(-122.3321);
  const [maxAttendees, setMaxAttendees] = React.useState(15);
  const [startTime, setStartTime] = React.useState('2026-12-15T18:00');
  const [endTime, setEndTime] = React.useState('2026-12-15T20:00');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [createdEventId, setCreatedEventId] = React.useState<string | null>(null);

  React.useEffect(() => {
    hobbiesApi
      .list({ limit: 50 })
      .then((res) => {
        setHobbies(res.items || []);
        if (!hobbyId && res.items?.length > 0) {
          setHobbyId(res.items[0]._id);
        }
      })
      .catch(() => {});
  }, [hobbyId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const startIso = new Date(startTime).toISOString();
      const endIso = endTime ? new Date(endTime).toISOString() : undefined;
      const created = await eventsApi.create({
        title,
        description,
        hobbyId,
        city,
        address,
        latitude: Number(latitude),
        longitude: Number(longitude),
        startDate: startIso,
        endDate: endIso,
        maxAttendees: Number(maxAttendees),
      });
      setCreatedEventId(created.id);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to publish event'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!authLoading && !isAuthenticated) {
    return (
      <div className="container mx-auto max-w-lg px-4 py-20 text-center space-y-4">
        <h2 className="text-2xl font-bold text-white">Sign In Required to Host Events</h2>
        <p className="text-xs text-zinc-400">
          Events are verified against authenticated organizers in PostgreSQL.
        </p>
        <Link href="/login" className="inline-block">
          <Button className="bg-green-600 text-xs font-semibold text-white hover:bg-green-700">
            <LogIn className="mr-1.5 h-3.5 w-3.5" />
            Log In
          </Button>
        </Link>
      </div>
    );
  }

  if (createdEventId) {
    return (
      <div className="container mx-auto max-w-lg px-4 py-20 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-green-800 bg-green-950 text-green-400">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-2xl font-bold text-white">Event Published!</h2>
        <p className="mt-2 text-xs text-zinc-400">
          Saved to PostgreSQL and published via Transactional Outbox to RabbitMQ.
        </p>
        <div className="mt-6 flex justify-center space-x-3">
          <Button
            size="sm"
            onClick={() => router.push(`/events/${createdEventId}`)}
            className="bg-green-600 text-xs font-semibold text-white hover:bg-green-700"
          >
            Open Event Page
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCreatedEventId(null);
              setTitle('');
              setDescription('');
            }}
            className="border-zinc-800 text-xs text-zinc-300"
          >
            Create Another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <Link
        href="/events"
        className="mb-6 inline-flex items-center space-x-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Cancel & Back to Events</span>
      </Link>

      <Card className="border-zinc-800 bg-zinc-950">
        <CardHeader>
          <div className="flex items-center space-x-2">
            <Badge variant="default" className="text-[10px]">
              Event Service
            </Badge>
          </div>
          <CardTitle className="text-2xl font-bold text-white">Host a Community Event</CardTitle>
          <CardDescription className="text-xs">
            Create an event with strict RSVP ceilings and automatic geospatial index registration
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="flex items-center space-x-2 rounded border border-red-800 bg-red-950/40 p-3 text-xs text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Event Title</label>
              <Input
                placeholder="e.g. Morning Bouldering & Coffee Session"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                minLength={3}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Description</label>
              <textarea
                placeholder="Describe the activity, skill level, and what participants should bring..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                rows={4}
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Associated Hobby</label>
              <select
                value={hobbyId}
                onChange={(e) => setHobbyId(e.target.value)}
                required
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
              >
                {hobbies.map((h) => (
                  <option key={h._id} value={h._id}>
                    {h.name} ({h.difficulty})
                  </option>
                ))}
              </select>
            </div>

            {/* Quick City Presets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">City & Venue</label>
                <div className="flex space-x-1.5">
                  {CITY_COORDINATES.map((preset) => (
                    <button
                      key={preset.city}
                      type="button"
                      onClick={() => {
                        setCity(preset.city);
                        setAddress(preset.address);
                        setLatitude(preset.lat);
                        setLongitude(preset.lng);
                      }}
                      className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400 hover:border-green-700 hover:text-green-400"
                    >
                      {preset.city}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  placeholder="City (e.g. Seattle)"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  required
                  className="text-xs"
                />
                <Input
                  placeholder="Street Address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  required
                  className="text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-zinc-500">Latitude</label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={latitude}
                    onChange={(e) => setLatitude(parseFloat(e.target.value))}
                    required
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-500">Longitude</label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={longitude}
                    onChange={(e) => setLongitude(parseFloat(e.target.value))}
                    required
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Capacity Ceiling */}
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <label className="text-xs font-medium text-zinc-300">
                  Max Attendees (ACID Ceiling)
                </label>
                <span className="font-mono text-xs text-green-400">{maxAttendees} spots</span>
              </div>
              <Input
                type="number"
                min={1}
                max={10000}
                value={maxAttendees}
                onChange={(e) => setMaxAttendees(parseInt(e.target.value, 10) || 1)}
                required
                className="text-xs"
              />
            </div>

            {/* Date & Time Range */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Start Time</label>
                <Input
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                  className="text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">End Time</label>
                <Input
                  type="datetime-local"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                  className="text-xs"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || !hobbyId}
              className="w-full bg-green-600 text-xs font-semibold text-white hover:bg-green-700"
            >
              {isSubmitting ? 'Publishing Event...' : 'Publish Event'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function CreateEventPage() {
  return (
    <React.Suspense
      fallback={
        <div className="container mx-auto max-w-2xl px-4 py-12 text-center text-xs text-zinc-400">
          Loading event wizard...
        </div>
      }
    >
      <CreateEventForm />
    </React.Suspense>
  );
}
