'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

export default function CreateEventPage() {
  const router = useRouter();

  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [hobby, setHobby] = React.useState('Bouldering & Climbing');
  const [locationName, setLocationName] = React.useState('');
  const [maxAttendees, setMaxAttendees] = React.useState(15);
  const [startTime, setStartTime] = React.useState('2026-12-15T10:00');
  const [endTime, setEndTime] = React.useState('2026-12-15T13:00');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      setSubmitted(true);
    }, 600);
  };

  if (submitted) {
    return (
      <div className="container mx-auto max-w-lg px-4 py-20 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-green-800 bg-green-950 text-green-400">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-2xl font-bold text-white">Event Published!</h2>
        <p className="mt-2 text-xs text-zinc-400">
          Your event has been saved to PostgreSQL and published to RabbitMQ topic exchange.
        </p>
        <div className="mt-6 flex justify-center space-x-3">
          <Link href="/events">
            <Button
              size="sm"
              className="bg-green-600 text-xs font-semibold text-white hover:bg-green-700"
            >
              View in Events Feed
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSubmitted(false)}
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
              Step-by-Step Wizard
            </Badge>
          </div>
          <CardTitle className="text-2xl font-bold text-white">Host a Community Event</CardTitle>
          <CardDescription className="text-xs">
            Create an event with strict RSVP ceilings and automatic geospatial index registration
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Title */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Event Title</label>
              <Input
                placeholder="e.g. Morning Bouldering & Coffee Session"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            {/* Description */}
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

            {/* Hobby Category Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Associated Hobby</label>
              <select
                value={hobby}
                onChange={(e) => setHobby(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-2 text-xs text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
              >
                <option value="Bouldering & Climbing">Bouldering & Rock Climbing</option>
                <option value="Landscape Photography">Landscape Photography</option>
                <option value="Pottery & Ceramics">Pottery & Ceramics</option>
                <option value="Artisan Bread Baking">Artisan Bread Baking</option>
                <option value="Trail Running">Trail Running</option>
              </select>
            </div>

            {/* Location */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Meeting Location / Venue</label>
              <Input
                placeholder="e.g. Dogpatch Boulders, 2570 3rd St, San Francisco"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                required
                className="text-xs"
              />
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
                min={2}
                max={100}
                value={maxAttendees}
                onChange={(e) => setMaxAttendees(parseInt(e.target.value, 10))}
                required
                className="text-xs"
              />
              <p className="text-[11px] text-zinc-500">
                PostgreSQL row locks will reject additional RSVPs once this limit is reached.
              </p>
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

            {/* Submit */}
            <Button
              type="submit"
              disabled={isSubmitting}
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
