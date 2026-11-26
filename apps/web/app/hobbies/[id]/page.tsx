'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Heart,
  Layers,
  MapPin,
  Plus,
  Users,
} from 'lucide-react';

import {
  authApi,
  Category,
  EventItem,
  eventsApi,
  hobbiesApi,
  Hobby,
  matchingApi,
} from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { ReviewsSection } from '@/components/reviews/reviews-section';

export default function HobbyDetailPage() {
  const params = useParams();
  const hobbyId = params.id as string;
  const { user, isAuthenticated, updateUser } = useAuthStore();

  const [hobby, setHobby] = React.useState<Hobby | null>(null);
  const [events, setEvents] = React.useState<EventItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [savingInterest, setSavingInterest] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const h = await hobbiesApi.getById(hobbyId);
        if (!active) return;
        setHobby(h);
        const relatedEvents = await eventsApi.list({ hobbyId: h._id });
        if (!active) return;
        setEvents(relatedEvents);
      } catch {
        if (active) setError('Hobby not found or unavailable.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [hobbyId]);

  const userInterests = user?.interests || [];
  const isInterested = React.useMemo(() => {
    if (!hobby) return false;
    const normalized = userInterests.map((i) => i.toLowerCase());
    return (
      normalized.includes(hobby.name.toLowerCase()) ||
      normalized.includes(hobby.slug.toLowerCase())
    );
  }, [hobby, userInterests]);

  const handleToggleInterest = async () => {
    if (!hobby || !user) return;
    setSavingInterest(true);
    try {
      const nextInterests = isInterested
        ? userInterests.filter(
            (i) =>
              i.toLowerCase() !== hobby.name.toLowerCase() &&
              i.toLowerCase() !== hobby.slug.toLowerCase(),
          )
        : [...userInterests, hobby.name];

      const updated = await authApi.updateProfile({ interests: nextInterests });
      updateUser({ interests: updated.interests || nextInterests });
      await matchingApi.updateInterests(user.id, nextInterests).catch(() => {});
    } finally {
      setSavingInterest(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto max-w-5xl px-4 py-12 text-center text-xs text-zinc-400">
        Loading hobby details...
      </div>
    );
  }

  if (error || !hobby) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-sm font-semibold text-zinc-200">{error || 'Hobby not found'}</p>
        <Link href="/hobbies" className="mt-4 inline-block text-xs text-green-400 hover:underline">
          ← Return to Hobby Directory
        </Link>
      </div>
    );
  }

  const categoryName =
    typeof hobby.category === 'object' && hobby.category !== null
      ? (hobby.category as Category).name
      : 'Community Hobby';

  return (
    <div className="container mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8">
      <Link
        href="/hobbies"
        className="inline-flex items-center space-x-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Hobby Directory</span>
      </Link>

      {/* Hero Info */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-6 space-y-4">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="text-xs">
                <Layers className="mr-1 h-3 w-3" />
                {categoryName}
              </Badge>
              <Badge variant="outline" className="border-zinc-800 font-mono text-[11px] uppercase text-zinc-300">
                {hobby.difficulty}
              </Badge>
              <Badge variant="outline" className="border-zinc-800 font-mono text-[11px] text-zinc-400">
                #{hobby.slug}
              </Badge>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">{hobby.name}</h1>
            <p className="max-w-2xl text-sm leading-relaxed text-zinc-300">{hobby.description}</p>
          </div>

          <div className="flex flex-col gap-2 sm:items-end">
            {isAuthenticated && (
              <Button
                size="sm"
                onClick={handleToggleInterest}
                disabled={savingInterest}
                className={
                  isInterested
                    ? 'border border-green-700 bg-green-950 text-xs text-green-300 hover:bg-zinc-900'
                    : 'bg-green-600 text-xs font-semibold text-white hover:bg-green-700'
                }
              >
                {isInterested ? (
                  <>
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    In Your Interests
                  </>
                ) : (
                  <>
                    <Heart className="mr-1.5 h-3.5 w-3.5" />
                    Follow Hobby Interest
                  </>
                )}
              </Button>
            )}
            <Link href={`/events/create?hobbyId=${hobby._id}`}>
              <Button variant="outline" size="sm" className="border-zinc-800 bg-zinc-900 text-xs text-zinc-200">
                <Plus className="mr-1.5 h-3.5 w-3.5 text-green-400" />
                Host a {hobby.name} Event
              </Button>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2">
          {hobby.tags.map((tag) => (
            <span
              key={tag}
              className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] text-zinc-300"
            >
              #{tag}
            </span>
          ))}
        </div>
      </div>

      {/* Upcoming Events for this Hobby */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center space-x-2">
            <Calendar className="h-4 w-4 text-green-400" />
            <span>Upcoming {hobby.name} Events ({events.length})</span>
          </h2>
          <Link href="/events" className="text-xs text-green-400 hover:underline">
            Explore All Events →
          </Link>
        </div>

        {events.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-8 text-center">
            <p className="text-xs text-zinc-400">
              No active events scheduled for {hobby.name} yet.
            </p>
            <Link href={`/events/create?hobbyId=${hobby._id}`} className="mt-3 inline-block">
              <Button size="sm" className="bg-green-600 text-xs text-white hover:bg-green-700">
                Create the First Event
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {events.map((evt) => {
              const pct = (evt.currentAttendees / (evt.maxAttendees || 1)) * 100;
              return (
                <Card key={evt.id} className="border-zinc-800 bg-zinc-950 hover:border-zinc-700">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>{new Date(evt.startDate).toLocaleDateString()}</span>
                      <span className="flex items-center">
                        <MapPin className="mr-1 h-3 w-3 text-green-400" />
                        {evt.city}
                      </span>
                    </div>
                    <CardTitle className="mt-1 text-base text-white">
                      <Link href={`/events/${evt.id}`} className="hover:text-green-400">
                        {evt.title}
                      </Link>
                    </CardTitle>
                    <CardDescription className="line-clamp-2 text-xs">
                      {evt.description}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span className="flex items-center">
                          <Users className="mr-1 h-3 w-3" />
                          {evt.currentAttendees} / {evt.maxAttendees} attending
                        </span>
                        <span className="text-green-400 font-semibold">{evt.status}</span>
                      </div>
                      <Progress value={pct} indicatorColor="bg-green-500" />
                    </div>
                    <Link href={`/events/${evt.id}`} className="block">
                      <Button size="sm" variant="outline" className="w-full border-zinc-800 text-xs">
                        View Event & RSVP
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <Separator className="bg-zinc-800" />

      {/* Ratings & Reviews for this Hobby */}
      <ReviewsSection targetId={hobby._id} targetType="HOBBY" targetName={hobby.name} />
    </div>
  );
}
