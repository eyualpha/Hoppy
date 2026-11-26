'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Calendar,
  LocateFixed,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';

import {
  computeMatchedEventSuggestions,
  EventItem,
  eventsApi,
  hobbiesApi,
  Hobby,
  HobbyRecommendation,
  matchingApi,
} from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

const GEO_PRESETS = [
  { label: 'Seattle, WA', lat: 47.6062, lng: -122.3321 },
  { label: 'San Francisco, CA', lat: 37.7749, lng: -122.4194 },
  { label: 'New York, NY', lat: 40.7128, lng: -74.006 },
];

export default function EventsPage() {
  const { user } = useAuthStore();

  const [events, setEvents] = React.useState<EventItem[]>([]);
  const [hobbies, setHobbies] = React.useState<Hobby[]>([]);
  const [recommendations, setRecommendations] = React.useState<HobbyRecommendation[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [search, setSearch] = React.useState('');
  const [selectedHobbyId, setSelectedHobbyId] = React.useState<string>('ALL');
  const [openSpotsOnly, setOpenSpotsOnly] = React.useState(false);
  const [matchedOnly, setMatchedOnly] = React.useState(false);

  // Geospatial nearby search state
  const [nearbyEnabled, setNearbyEnabled] = React.useState(false);
  const [geoLat, setGeoLat] = React.useState(47.6062);
  const [geoLng, setGeoLng] = React.useState(-122.3321);
  const [geoLabel, setGeoLabel] = React.useState('Seattle, WA');
  const [radiusKm, setRadiusKm] = React.useState(25);

  const hobbyNameById = React.useMemo(() => {
    const map = new Map<string, string>();
    hobbies.forEach((h) => map.set(h._id, h.name));
    return map;
  }, [hobbies]);

  const loadData = React.useCallback(async () => {
    try {
      setLoading(true);
      const [eventsRes, hobbiesRes, recsRes] = await Promise.all([
        nearbyEnabled
          ? eventsApi.nearby({ latitude: geoLat, longitude: geoLng, radiusKm })
          : eventsApi.list({
              ...(selectedHobbyId !== 'ALL' ? { hobbyId: selectedHobbyId } : {}),
            }),
        hobbiesApi.list({ limit: 50 }).catch(() => ({ items: [] as Hobby[] })),
        matchingApi.getRecommendations(user?.id || 'guest-discover').catch(() => null),
      ]);
      setEvents(eventsRes || []);
      setHobbies(hobbiesRes.items || []);
      if (recsRes) {
        setRecommendations(recsRes.recommendations || []);
      }
    } finally {
      setLoading(false);
    }
  }, [nearbyEnabled, geoLat, geoLng, radiusKm, selectedHobbyId, user?.id]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setGeoLat(Number(pos.coords.latitude.toFixed(4)));
      setGeoLng(Number(pos.coords.longitude.toFixed(4)));
      setGeoLabel('Current GPS');
      setNearbyEnabled(true);
    });
  };

  const matchMap = React.useMemo(() => {
    const suggestions = computeMatchedEventSuggestions(
      events,
      recommendations,
      user?.interests || [],
    );
    return new Map(suggestions.map((s) => [s.event.id, s]));
  }, [events, recommendations, user?.interests]);

  const filteredEvents = React.useMemo(() => {
    const list = events.filter((evt) => {
      const q = search.toLowerCase().trim();
      const matchesSearch =
        !q ||
        evt.title.toLowerCase().includes(q) ||
        evt.description.toLowerCase().includes(q) ||
        evt.city.toLowerCase().includes(q) ||
        evt.address.toLowerCase().includes(q);
      const matchesHobby = selectedHobbyId === 'ALL' || evt.hobbyId === selectedHobbyId;
      const matchesSpots = !openSpotsOnly || evt.currentAttendees < evt.maxAttendees;
      const matchesRec = !matchedOnly || matchMap.has(evt.id);
      return matchesSearch && matchesHobby && matchesSpots && matchesRec;
    });

    if (matchedOnly) {
      return [...list].sort(
        (a, b) => (matchMap.get(b.id)?.matchScore ?? 0) - (matchMap.get(a.id)?.matchScore ?? 0),
      );
    }
    return list;
  }, [events, search, selectedHobbyId, openSpotsOnly, matchedOnly, matchMap]);

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-800 pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Explore Events</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Live community gatherings with ACID capacity ceilings, geospatial B-tree queries & TF-IDF
            matching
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
      <div className="my-6 flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <Input
            placeholder="Search by title, city, address or keyword..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedHobbyId}
            onChange={(e) => setSelectedHobbyId(e.target.value)}
            className="h-9 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
          >
            <option value="ALL">All Hobbies</option>
            {hobbies.map((h) => (
              <option key={h._id} value={h._id}>
                {h.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setMatchedOnly(!matchedOnly)}
            className={`flex items-center space-x-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
              matchedOnly
                ? 'border-green-600 bg-green-950 text-green-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-green-400" />
            <span>Matched Suggestions</span>
          </button>

          <button
            onClick={() => setOpenSpotsOnly(!openSpotsOnly)}
            className={`rounded border px-3 py-1.5 text-xs transition-colors ${
              openSpotsOnly
                ? 'border-green-600 bg-green-950 text-green-400'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Open Spots Only
          </button>
        </div>
      </div>

      {/* Main Content: Split Grid / Geospatial Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Cols: Events Feed */}
        <div className="space-y-4 lg:col-span-2">
          {loading ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-12 text-center text-xs text-zinc-500">
              Querying Event Service...
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-12 text-center">
              <Calendar className="mx-auto h-8 w-8 text-zinc-600" />
              <p className="mt-3 text-sm font-semibold text-zinc-300">
                No events match your current filters.
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Try adjusting your radius, clearing search, or disabling Matched Suggestions.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setSelectedHobbyId('ALL');
                  setOpenSpotsOnly(false);
                  setMatchedOnly(false);
                  setNearbyEnabled(false);
                }}
                className="mt-4 text-xs"
              >
                Reset All Filters
              </Button>
            </div>
          ) : (
            filteredEvents.map((evt) => {
              const spotsLeft = evt.maxAttendees - evt.currentAttendees;
              const isFull = spotsLeft <= 0 || evt.status === 'CANCELLED';
              const capacityPercent = (evt.currentAttendees / (evt.maxAttendees || 1)) * 100;
              const hobbyLabel = hobbyNameById.get(evt.hobbyId) || 'Community Event';
              const matchInfo = matchMap.get(evt.id);

              return (
                <Card key={evt.id} className="transition-colors hover:border-zinc-700">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-[11px]">
                          {hobbyLabel}
                        </Badge>
                        {matchInfo && (
                          <Badge className="border-green-700 bg-green-950 font-mono text-[10px] text-green-400">
                            {matchInfo.matchScore}% Match
                          </Badge>
                        )}
                        {evt.status === 'CANCELLED' && (
                          <Badge className="border-red-800 bg-red-950 text-[10px] text-red-400">
                            CANCELLED
                          </Badge>
                        )}
                        <span className="text-xs text-zinc-400">
                          {new Date(evt.startDate).toLocaleString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      <span className="flex items-center text-xs text-zinc-400">
                        <MapPin className="mr-1 h-3 w-3 text-green-400" />
                        {evt.distanceKm !== undefined ? `${evt.distanceKm.toFixed(1)} km • ` : ''}
                        {evt.city}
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
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-400">
                          {evt.currentAttendees} / {evt.maxAttendees} attendees
                        </span>
                        {evt.status === 'CANCELLED' ? (
                          <span className="font-semibold text-red-400">Cancelled</span>
                        ) : isFull ? (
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
                      <div className="flex items-center space-x-3 text-xs text-zinc-400">
                        <span className="flex items-center space-x-1">
                          <Star className="h-3.5 w-3.5 fill-green-500 text-green-500" />
                          <span className="font-mono text-white">
                            {evt.averageRating > 0 ? evt.averageRating.toFixed(1) : 'New'}
                          </span>
                        </span>
                        <span className="text-zinc-500">{evt.address}</span>
                      </div>
                      <div className="flex space-x-2">
                        <Link href={`/events/${evt.id}`}>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 border-zinc-800 text-xs"
                          >
                            Details & Reviews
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
                            {evt.status === 'CANCELLED'
                              ? 'Cancelled'
                              : isFull
                              ? 'Sold Out'
                              : 'RSVP'}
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

        {/* Right 1 Col: Interactive Geospatial Nearby Query Panel */}
        <div className="space-y-4">
          <div className="sticky top-20 rounded-lg border border-zinc-800 bg-zinc-950 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <MapPin className="h-4 w-4 text-green-500" />
                <h3 className="text-sm font-semibold text-white">Geospatial Nearby Search</h3>
              </div>
              <button
                onClick={() => setNearbyEnabled(!nearbyEnabled)}
                className={`rounded border px-2 py-0.5 text-[10px] font-mono transition-colors ${
                  nearbyEnabled
                    ? 'border-green-600 bg-green-950 text-green-400'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                {nearbyEnabled ? 'GEO: ON' : 'GEO: OFF'}
              </button>
            </div>

            {/* Live Coordinate Plot */}
            <div className="relative h-56 w-full overflow-hidden rounded-md border border-zinc-800 bg-zinc-900">
              <svg viewBox="0 0 200 140" className="h-full w-full">
                {[20, 40, 60, 80, 100, 120].map((y) => (
                  <line key={y} x1="0" y1={y} x2="200" y2={y} stroke="#27272a" strokeWidth="0.5" />
                ))}
                {[40, 80, 120, 160].map((x) => (
                  <line key={x} x1={x} y1="0" x2={x} y2="140" stroke="#27272a" strokeWidth="0.5" />
                ))}
                <circle
                  cx="100"
                  cy="70"
                  r={Math.min(58, Math.max(15, radiusKm / 2))}
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle cx="100" cy="70" r="3" fill="#ffffff" />
                {filteredEvents.map((evt) => {
                  const dx = Math.max(-85, Math.min(85, (evt.longitude - geoLng) * 600));
                  const dy = Math.max(-55, Math.min(55, (geoLat - evt.latitude) * 600));
                  const full = evt.currentAttendees >= evt.maxAttendees;
                  return (
                    <g key={evt.id}>
                      <circle
                        cx={100 + dx}
                        cy={70 + dy}
                        r="4.5"
                        fill={full ? '#ef4444' : '#22c55e'}
                      />
                    </g>
                  );
                })}
              </svg>

              <div className="absolute bottom-2 left-2 flex items-center space-x-2 rounded bg-black/80 px-2 py-1 text-[10px] text-zinc-300">
                <span className="h-2 w-2 rounded-full bg-green-500" />
                <span>{filteredEvents.length} plotted</span>
              </div>
              <div className="absolute bottom-2 right-2 rounded bg-black/80 px-2 py-1 font-mono text-[10px] text-zinc-400">
                {geoLat.toFixed(2)}, {geoLng.toFixed(2)}
              </div>
            </div>

            {/* Presets & Controls */}
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {GEO_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => {
                      setGeoLat(preset.lat);
                      setGeoLng(preset.lng);
                      setGeoLabel(preset.label);
                      setNearbyEnabled(true);
                    }}
                    className={`rounded border px-2 py-1 text-[10px] transition-colors ${
                      geoLabel === preset.label && nearbyEnabled
                        ? 'border-green-600 bg-green-950 text-green-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Search Radius</span>
                  <span className="font-mono text-green-400">{radiusKm} km</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[5, 25, 50, 200].map((r) => (
                    <button
                      key={r}
                      onClick={() => {
                        setRadiusKm(r);
                        setNearbyEnabled(true);
                      }}
                      className={`rounded border py-1 font-mono text-[10px] ${
                        radiusKm === r
                          ? 'border-green-600 bg-green-950 text-green-400'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {r}km
                    </button>
                  ))}
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={handleUseMyLocation}
                className="w-full border-zinc-800 bg-zinc-900 text-xs text-zinc-200 hover:border-green-700"
              >
                <LocateFixed className="mr-1.5 h-3.5 w-3.5 text-green-400" />
                Use Browser GPS Location
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
