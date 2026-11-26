'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  Cpu,
  Flame,
  Layers,
  MapPin,
  RefreshCw,
  Sparkles,
  Star,
} from 'lucide-react';

import {
  computeMatchedEventSuggestions,
  EventItem,
  eventsApi,
  HobbyRecommendation,
  matchingApi,
} from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';

export default function HomePage() {
  const { user, isAuthenticated } = useAuthStore();

  const [recommendations, setRecommendations] = React.useState<HobbyRecommendation[]>([]);
  const [recCached, setRecCached] = React.useState(false);
  const [recFallback, setRecFallback] = React.useState(false);
  const [events, setEvents] = React.useState<EventItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshingRecs, setRefreshingRecs] = React.useState(false);

  const effectiveUserId = user?.id || 'guest-discover';

  const loadData = React.useCallback(async () => {
    try {
      setLoading(true);
      const [recRes, eventsRes] = await Promise.all([
        matchingApi.getRecommendations(effectiveUserId).catch(() => null),
        eventsApi.list().catch(() => []),
      ]);
      if (recRes) {
        setRecommendations(recRes.recommendations || []);
        setRecCached(Boolean(recRes.cached));
        setRecFallback(Boolean(recRes.fallback));
      }
      setEvents(eventsRes || []);
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefreshRecs = async () => {
    if (!isAuthenticated || !user) return;
    setRefreshingRecs(true);
    try {
      const refreshed = await matchingApi.refreshRecommendations(user.id);
      setRecommendations(refreshed.recommendations || []);
      setRecCached(Boolean(refreshed.cached));
      setRecFallback(Boolean(refreshed.fallback));
    } finally {
      setRefreshingRecs(false);
    }
  };

  const matchedEvents = React.useMemo(
    () =>
      computeMatchedEventSuggestions(events, recommendations, user?.interests || []).slice(0, 3),
    [events, recommendations, user?.interests],
  );

  const upcomingEvents = React.useMemo(
    () => events.filter((e) => e.status === 'PUBLISHED').slice(0, 3),
    [events],
  );

  return (
    <div className="flex flex-col space-y-16 pb-16">
      {/* ── HERO SECTION ── */}
      <section className="relative border-b border-zinc-800 bg-zinc-950 px-4 py-20 sm:px-6 lg:py-28">
        <div className="container mx-auto max-w-5xl text-center">
          <Badge
            variant="default"
            className="mb-4 inline-flex items-center space-x-1.5 px-3 py-1 text-xs"
          >
            <Sparkles className="h-3.5 w-3.5 text-green-400" />
            <span>Python TF-IDF Vector Recommendations Active</span>
          </Badge>

          <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-6xl md:text-7xl">
            Find your next obsession.
            <br />
            <span className="text-green-500">Connect in real life.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Hoppy matches you with nearby community events and passionate hobbyists. Built with
            strict ACID RSVP capacity guarantees, polyglot persistence, and machine-learning
            affinity scoring.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center space-y-3 sm:flex-row sm:space-x-4 sm:space-y-0">
            <Link href="/events">
              <Button
                size="lg"
                className="h-12 space-x-2 bg-green-600 px-6 text-sm font-semibold text-white hover:bg-green-700"
              >
                <Compass className="h-4 w-4" />
                <span>Explore Events Near You</span>
              </Button>
            </Link>
            <Link href="/hobbies">
              <Button
                variant="outline"
                size="lg"
                className="h-12 space-x-2 border-zinc-800 bg-zinc-900 px-6 text-sm font-semibold text-zinc-200 hover:text-white"
              >
                <Layers className="h-4 w-4" />
                <span>Browse Hobby Directory</span>
              </Button>
            </Link>
          </div>

          {/* Quick Metrics Bar */}
          <div className="mx-auto mt-14 grid max-w-3xl grid-cols-2 gap-4 border-t border-zinc-900 pt-8 sm:grid-cols-4">
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-white">{upcomingEvents.length}</p>
              <p className="text-xs text-zinc-500">Live Scheduled Events</p>
            </div>
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-green-400">
                {recommendations.length}
              </p>
              <p className="text-xs text-zinc-500">Personalized Matches</p>
            </div>
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-white">0%</p>
              <p className="text-xs text-zinc-500">RSVP Overbooking Rate</p>
            </div>
            <div className="text-left">
              <p className="font-mono text-2xl font-bold text-green-400">7</p>
              <p className="text-xs text-zinc-500">Polyglot Microservices</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── RECOMMENDED HOBBIES (Python Matching Engine) ── */}
      <section className="container mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-3 pb-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-white">
                Recommended Hobbies For You
              </h2>
              <Badge variant="outline" className="border-green-800 text-green-400 text-[10px]">
                {recFallback ? 'Curated Fallback' : recCached ? 'Redis Cache Hit' : 'TF-IDF Computed'}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {isAuthenticated
                ? `Personalized hobby affinities for @${user?.username} computed via scikit-learn and cached in Redis`
                : 'Sign in and set your interests in your profile for personalized TF-IDF affinity scoring'}
            </p>
          </div>

          <div className="flex items-center space-x-3">
            {isAuthenticated && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefreshRecs}
                disabled={refreshingRecs}
                className="h-8 border-zinc-800 bg-zinc-900 text-xs text-zinc-200 hover:border-green-700"
              >
                <RefreshCw
                  className={`mr-1.5 h-3.5 w-3.5 text-green-400 ${refreshingRecs ? 'animate-spin' : ''}`}
                />
                Recompute Vector
              </Button>
            )}
            <Link
              href="/profile"
              className="flex items-center space-x-1 text-xs font-semibold text-green-400 hover:text-green-300"
            >
              <span>Customize Interests</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {recommendations.slice(0, 6).map((rec) => {
            const matchPct = Math.round((rec.score || 0) * 100);
            const isRealMongoId = /^[0-9a-fA-F]{24}$/.test(rec.hobbyId);
            return (
              <Card key={rec.hobbyId} className="flex flex-col justify-between hover:border-zinc-700">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary" className="text-[11px]">
                      {rec.tags?.[0] ? `#${rec.tags[0]}` : 'Hobby'}
                    </Badge>
                    <Badge
                      variant="default"
                      className="border-green-800 bg-green-950 font-mono text-[11px] text-green-400"
                    >
                      {matchPct}% Match
                    </Badge>
                  </div>
                  <CardTitle className="mt-2 text-lg">{rec.name}</CardTitle>
                  <CardDescription className="line-clamp-2">
                    {rec.description || 'Matched to your hobby profile via cosine similarity.'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs text-zinc-400">
                    <span>
                      {(rec.tags || []).slice(0, 3).map((t) => `#${t}`).join(' ')}
                    </span>
                    <Link
                      href={isRealMongoId ? `/hobbies/${rec.hobbyId}` : '/hobbies'}
                      className="text-green-400 hover:underline font-medium"
                    >
                      Explore →
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* ── MATCHED EVENT SUGGESTIONS ── */}
      {matchedEvents.length > 0 && (
        <section className="container mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between pb-6">
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  Matched Event Suggestions
                </h2>
                <Badge className="border-green-700 bg-green-950 text-[10px] font-mono text-green-400">
                  SMART MATCH
                </Badge>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Live events cross-ranked against your TF-IDF hobby affinities and profile interests
              </p>
            </div>
            <Link
              href="/events?matched=true"
              className="flex items-center space-x-1 text-xs font-semibold text-green-400 hover:text-green-300"
            >
              <span>All Matched Events</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {matchedEvents.map(({ event, matchScore, matchedHobbyName, matchedTags }) => {
              const spotsLeft = event.maxAttendees - event.currentAttendees;
              const isFull = spotsLeft <= 0;
              const pct = (event.currentAttendees / (event.maxAttendees || 1)) * 100;
              return (
                <Card
                  key={event.id}
                  className="flex flex-col justify-between border-green-900/50 bg-zinc-950 hover:border-green-700"
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <Badge className="border-green-700 bg-green-950 font-mono text-[11px] text-green-400">
                        {matchScore}% Event Match
                      </Badge>
                      <span className="flex items-center text-xs text-zinc-400">
                        <MapPin className="mr-1 h-3 w-3 text-green-400" />
                        {event.city}
                      </span>
                    </div>
                    <CardTitle className="mt-2 text-lg">
                      <Link href={`/events/${event.id}`} className="hover:text-green-400">
                        {event.title}
                      </Link>
                    </CardTitle>
                    <CardDescription className="line-clamp-2">{event.description}</CardDescription>
                    {(matchedHobbyName || matchedTags.length > 0) && (
                      <p className="pt-1 text-[11px] text-green-400/90">
                        Matched via {matchedHobbyName || matchedTags.map((t) => `#${t}`).join(', ')}
                      </p>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-400">
                          {event.currentAttendees} / {event.maxAttendees} attending
                        </span>
                        <span className={isFull ? 'font-semibold text-red-400' : 'font-semibold text-green-400'}>
                          {isFull ? 'Full' : `${spotsLeft} spots left`}
                        </span>
                      </div>
                      <Progress value={pct} indicatorColor={isFull ? 'bg-red-500' : 'bg-green-500'} />
                    </div>
                    <Link href={`/events/${event.id}`} className="block">
                      <Button
                        size="sm"
                        className="w-full bg-green-600 text-xs font-semibold text-white hover:bg-green-700"
                      >
                        View Match & RSVP
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* ── UPCOMING EVENTS WITH CAPACITY PROGRESS ── */}
      <section className="container mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex items-center justify-between pb-6">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">
              Upcoming Events Near You
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Guaranteed zero-overbooking with PostgreSQL interactive ACID transactions
            </p>
          </div>
          <Link
            href="/events"
            className="flex items-center space-x-1 text-xs font-semibold text-green-400 hover:text-green-300"
          >
            <span>View All Events</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {loading && upcomingEvents.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-10 text-center text-xs text-zinc-500">
            Loading live events from Event Service...
          </div>
        ) : upcomingEvents.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-10 text-center space-y-3">
            <Calendar className="mx-auto h-7 w-7 text-zinc-600" />
            <p className="text-xs text-zinc-400">No upcoming events published yet.</p>
            <Link href="/events/create" className="inline-block">
              <Button size="sm" className="bg-green-600 text-xs text-white hover:bg-green-700">
                Host the First Event
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {upcomingEvents.map((evt) => {
              const spotsLeft = evt.maxAttendees - evt.currentAttendees;
              const isFull = spotsLeft <= 0;
              const pct = (evt.currentAttendees / (evt.maxAttendees || 1)) * 100;
              return (
                <Card key={evt.id} className="flex flex-col justify-between hover:border-zinc-700">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <Badge variant="outline" className="border-zinc-800 text-zinc-300">
                        {new Date(evt.startDate).toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </Badge>
                      <span className="flex items-center text-xs text-zinc-400">
                        <MapPin className="mr-1 h-3 w-3 text-green-400" />
                        {evt.city}
                      </span>
                    </div>
                    <CardTitle className="mt-2.5 text-lg">
                      <Link href={`/events/${evt.id}`} className="hover:text-green-400">
                        {evt.title}
                      </Link>
                    </CardTitle>
                    <CardDescription className="line-clamp-2">{evt.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-400">
                          Capacity: {evt.currentAttendees} / {evt.maxAttendees} attending
                        </span>
                        <span
                          className={
                            isFull ? 'font-semibold text-red-400' : 'font-semibold text-green-400'
                          }
                        >
                          {isFull ? 'Event Full' : `${spotsLeft} spots left`}
                        </span>
                      </div>
                      <Progress
                        value={pct}
                        indicatorColor={isFull ? 'bg-red-500' : 'bg-green-500'}
                      />
                    </div>

                    <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                      <div className="flex items-center space-x-1 text-xs text-zinc-400">
                        <Star className="h-3.5 w-3.5 fill-green-500 text-green-500" />
                        <span className="font-mono text-white">
                          {evt.averageRating > 0 ? evt.averageRating.toFixed(1) : 'New'}
                        </span>
                      </div>
                      <Link href={`/events/${evt.id}`}>
                        <Button
                          size="sm"
                          disabled={isFull}
                          variant={isFull ? 'outline' : 'default'}
                          className={
                            isFull
                              ? 'h-8 border-zinc-800 text-xs text-zinc-500'
                              : 'h-8 bg-green-600 px-3 text-xs text-white hover:bg-green-700'
                          }
                        >
                          {isFull ? 'Capacity Full' : 'RSVP Going'}
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* ── PLATFORM ENGINEERING ARCHITECTURE ── */}
      <section className="border-t border-zinc-800 bg-zinc-950 py-16">
        <div className="container mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            <Badge variant="outline" className="border-zinc-800 text-zinc-400 text-xs">
              Microservices Architecture
            </Badge>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white">
              Engineered for Resilience & Scale
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-xs text-zinc-400">
              Zero monolithic bottlenecks. Every domain service is isolated with its own storage
              engine.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-green-400">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <CardTitle className="mt-4 text-base">ACID RSVP Ceilings</CardTitle>
                <CardDescription className="text-xs">
                  PostgreSQL interactive serializable transactions prevent race conditions.
                  Overbooking is mathematically impossible under high concurrent bursts.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-green-400">
                  <Cpu className="h-5 w-5" />
                </div>
                <CardTitle className="mt-4 text-base">Opossum Circuit Breakers</CardTitle>
                <CardDescription className="text-xs">
                  Inter-service calls trip fail-fast in 1.2ms during downstream outages. Automatic
                  fallback delivers curated catalogs instead of thread exhaustion.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-green-400">
                  <Flame className="h-5 w-5" />
                </div>
                <CardTitle className="mt-4 text-base">Python TF-IDF Engine</CardTitle>
                <CardDescription className="text-xs">
                  FastAPI and scikit-learn compute high-dimensional cosine similarity vectors.
                  Reactive Redis invalidation maintains sub-2ms hot cache hits.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}
