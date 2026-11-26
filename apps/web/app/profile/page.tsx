'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  LogIn,
  Plus,
  Save,
  Sparkles,
} from 'lucide-react';

import {
  authApi,
  computeMatchedEventSuggestions,
  EventItem,
  eventsApi,
  extractErrorMessage,
  hobbiesApi,
  HobbyRecommendation,
  matchingApi,
} from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

const DEFAULT_TAGS = [
  'bouldering',
  'rock climbing',
  'photography',
  'film photography',
  'pottery',
  'sourdough',
  'trail running',
  'board games',
  'digital illustration',
  'urban gardening',
  'cycling',
  'hiking',
];

export default function ProfilePage() {
  const { user, updateUser, isAuthenticated, isLoading: authLoading } = useAuthStore();

  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [bio, setBio] = React.useState('');
  const [selectedInterests, setSelectedInterests] = React.useState<string[]>([]);
  const [customTag, setCustomTag] = React.useState('');
  const [availableTags, setAvailableTags] = React.useState<string[]>(DEFAULT_TAGS);

  const [recommendations, setRecommendations] = React.useState<HobbyRecommendation[]>([]);
  const [events, setEvents] = React.useState<EventItem[]>([]);
  const [myRsvps, setMyRsvps] = React.useState<Array<{ event: EventItem; status: string }>>([]);

  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  React.useEffect(() => {
    if (!isAuthenticated || !user) return;

    let active = true;
    async function load() {
      try {
        const [profile, hobbiesRes, eventsList] = await Promise.all([
          authApi.getProfile().catch(() => user),
          hobbiesApi.list({ limit: 30 }).catch(() => ({ items: [] })),
          eventsApi.list().catch(() => []),
        ]);

        if (!active || !profile) return;
        setFirstName(profile.firstName || '');
        setLastName(profile.lastName || '');
        setBio(profile.bio || '');
        setSelectedInterests(profile.interests || []);
        updateUser(profile);

        // Build rich selectable tag list from real hobbies + defaults
        const tagSet = new Set(DEFAULT_TAGS);
        hobbiesRes.items.forEach((h) => {
          tagSet.add(h.name.toLowerCase());
          h.tags.forEach((t) => tagSet.add(t.toLowerCase()));
        });
        setAvailableTags(Array.from(tagSet).slice(0, 24));
        setEvents(eventsList);

        // Fetch RSVPs for current user across published events
        const rsvpChecks = await Promise.all(
          eventsList.map(async (evt) => {
            try {
              const mine = await eventsApi.getMyRsvp(evt.id);
              if (mine.hasRsvp && mine.rsvp) {
                return { event: evt, status: mine.rsvp.status as string };
              }
            } catch {}
            return null;
          }),
        );
        if (active) {
          setMyRsvps(rsvpChecks.filter((x): x is { event: EventItem; status: string } => x !== null));
        }

        const recRes = await matchingApi.getRecommendations(profile.id).catch(() => null);
        if (active && recRes) {
          setRecommendations(recRes.recommendations || []);
        }
      } catch {}
    }
    load();
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id]);

  const toggleInterest = (tag: string) => {
    setSelectedInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleAddCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customTag.trim().toLowerCase();
    if (!cleaned) return;
    if (!availableTags.includes(cleaned)) {
      setAvailableTags((prev) => [cleaned, ...prev]);
    }
    if (!selectedInterests.includes(cleaned)) {
      setSelectedInterests((prev) => [...prev, cleaned]);
    }
    setCustomTag('');
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    setNotice(null);
    try {
      const updated = await authApi.updateProfile({
        firstName: firstName.trim() || null,
        lastName: lastName.trim() || null,
        bio: bio.trim() || null,
        interests: selectedInterests,
      });
      updateUser(updated);

      // Sync immediately with Python Matching Engine Redis set & recompute matches
      await matchingApi.updateInterests(user.id, selectedInterests).catch(() => {});
      const refreshed = await matchingApi.getRecommendations(user.id).catch(() => null);
      if (refreshed) {
        setRecommendations(refreshed.recommendations || []);
      }

      setNotice({
        type: 'success',
        text: 'Profile saved to PostgreSQL and TF-IDF matching vector recomputed!',
      });
    } catch (err) {
      setNotice({ type: 'error', text: extractErrorMessage(err, 'Failed to save profile') });
    } finally {
      setSaving(false);
    }
  };

  const matchedEvents = React.useMemo(
    () => computeMatchedEventSuggestions(events, recommendations, selectedInterests).slice(0, 4),
    [events, recommendations, selectedInterests],
  );

  const hostedEvents = React.useMemo(
    () => events.filter((e) => e.organizerId === user?.id),
    [events, user?.id],
  );

  if (!authLoading && !isAuthenticated) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Your Profile & Matching Interests</h1>
        <p className="text-xs text-zinc-400">
          Log in to manage your bio, interests, live TF-IDF event suggestions, and RSVPs.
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

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-8">
      {/* Profile Header */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-6">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16 border border-zinc-700 bg-zinc-900">
              <AvatarFallback className="text-lg font-bold text-green-400">
                {user ? user.username.slice(0, 2).toUpperCase() : 'ME'}
              </AvatarFallback>
            </Avatar>

            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <h1 className="text-2xl font-bold text-white">{user?.username}</h1>
                <Badge variant="default" className="text-[10px]">
                  {user?.username === 'eyu_ashenafi' ? 'SUPERUSER' : 'Verified Member'}
                </Badge>
              </div>
              <p className="text-xs text-zinc-400">
                {user?.email} • Joined{' '}
                {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : ''}
              </p>
            </div>
          </div>

          <Button
            size="sm"
            onClick={handleSave}
            disabled={saving}
            className="h-9 space-x-1.5 bg-green-600 px-4 text-xs font-semibold text-white hover:bg-green-700"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save Profile & Interests'}</span>
          </Button>
        </div>

        {/* User stats */}
        <div className="mt-6 grid grid-cols-3 gap-4 border-t border-zinc-900 pt-4 text-center">
          <div>
            <p className="font-mono text-xl font-bold text-white">{myRsvps.length}</p>
            <p className="text-[11px] text-zinc-500">Active RSVPs</p>
          </div>
          <div>
            <p className="font-mono text-xl font-bold text-green-400">{hostedEvents.length}</p>
            <p className="text-[11px] text-zinc-500">Events Hosted</p>
          </div>
          <div>
            <p className="font-mono text-xl font-bold text-white">{selectedInterests.length}</p>
            <p className="text-[11px] text-zinc-500">Tracked Interests</p>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center space-x-2 rounded border px-4 py-3 text-xs ${
            notice.type === 'success'
              ? 'border-green-700 bg-green-950/40 text-green-300'
              : 'border-red-800 bg-red-950/40 text-red-300'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-green-400" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-400" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Editable Profile Info */}
      <Card className="border-zinc-800 bg-zinc-950">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Profile Information</CardTitle>
          <CardDescription className="text-xs">
            Persisted in User Service PostgreSQL database
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-300">First Name</label>
              <Input
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First name"
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-300">Last Name</label>
              <Input
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last name"
                className="text-xs"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-300">Bio</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={2}
              placeholder="Tell other hobbyists what you love exploring..."
              className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
            />
          </div>
        </CardContent>
      </Card>

      {/* Interest Affinities Manager */}
      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-lg font-bold text-white">Your Interest Affinities</h2>
              <Badge variant="outline" className="border-green-800 text-green-400 text-[10px]">
                Drives Python Matching Engine
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Saving invalidates your Redis cache and recomputes TF-IDF cosine similarity matches.
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            {availableTags.map((tag) => {
              const active = selectedInterests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border border-green-600 bg-green-950 text-green-300'
                      : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  {active ? '✓ ' : '+ '}
                  {tag}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAddCustomTag} className="flex space-x-2 border-t border-zinc-900 pt-3">
            <Input
              value={customTag}
              onChange={(e) => setCustomTag(e.target.value)}
              placeholder="Add custom interest keyword (e.g. espresso, robotics)..."
              className="text-xs"
            />
            <Button type="submit" variant="outline" size="sm" className="border-zinc-800 text-xs">
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add Tag
            </Button>
          </form>
        </div>
      </div>

      {/* Live Matched Event Suggestions */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-white flex items-center space-x-2">
          <Sparkles className="h-4 w-4 text-green-400" />
          <span>Matched Event Suggestions ({matchedEvents.length})</span>
        </h2>
        {matchedEvents.length === 0 ? (
          <p className="rounded-lg border border-zinc-800 bg-zinc-950 p-5 text-xs text-zinc-400">
            Select interests above and save to match with upcoming community events!
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {matchedEvents.map(({ event, matchScore, matchedHobbyName }) => (
              <Card key={event.id} className="border-zinc-800 bg-zinc-950">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center space-x-2">
                      <Badge className="border-green-700 bg-green-950 font-mono text-[10px] text-green-400">
                        {matchScore}% Match
                      </Badge>
                      {matchedHobbyName && (
                        <span className="text-[10px] text-zinc-400 truncate">
                          {matchedHobbyName}
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/events/${event.id}`}
                      className="mt-1 block truncate text-sm font-semibold text-white hover:text-green-400"
                    >
                      {event.title}
                    </Link>
                    <p className="text-[11px] text-zinc-400">
                      {event.city} • {new Date(event.startDate).toLocaleDateString()}
                    </p>
                  </div>
                  <Link href={`/events/${event.id}`}>
                    <Button size="sm" variant="outline" className="border-zinc-800 text-xs">
                      View
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* My Active RSVPs */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-white flex items-center space-x-2">
          <Calendar className="h-4 w-4 text-green-400" />
          <span>My Upcoming RSVPs ({myRsvps.length})</span>
        </h2>
        {myRsvps.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-6 text-center text-xs text-zinc-400">
            You haven&apos;t RSVP&apos;d to any events yet.{' '}
            <Link href="/events" className="text-green-400 hover:underline">
              Explore upcoming events →
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {myRsvps.map(({ event, status }) => (
              <Card key={event.id} className="border-zinc-800 bg-zinc-950">
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <Link
                      href={`/events/${event.id}`}
                      className="text-sm font-semibold text-white hover:text-green-400"
                    >
                      {event.title}
                    </Link>
                    <p className="text-xs text-zinc-400">
                      {new Date(event.startDate).toLocaleDateString()} • {event.address}
                    </p>
                  </div>
                  <Badge variant="default" className="text-xs font-mono">
                    {status}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
