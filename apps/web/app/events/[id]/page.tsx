'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Star,
  XCircle,
} from 'lucide-react';

import {
  EventItem,
  eventsApi,
  extractErrorMessage,
  hobbiesApi,
  Hobby,
  RsvpRecord,
  RsvpStatus,
} from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { ReviewsSection } from '@/components/reviews/reviews-section';

export default function EventDetailPage() {
  const params = useParams();
  const eventId = params.id as string;
  const { user, isAuthenticated, isSuperuser } = useAuthStore();

  const [event, setEvent] = React.useState<EventItem | null>(null);
  const [hobby, setHobby] = React.useState<Hobby | null>(null);
  const [rsvps, setRsvps] = React.useState<RsvpRecord[]>([]);
  const [myRsvp, setMyRsvp] = React.useState<RsvpStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [actionMsg, setActionMsg] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [rsvpBusy, setRsvpBusy] = React.useState(false);

  // Organizer Edit & Cancel controls
  const [editing, setEditing] = React.useState(false);
  const [editTitle, setEditTitle] = React.useState('');
  const [editDescription, setEditDescription] = React.useState('');
  const [editMaxAttendees, setEditMaxAttendees] = React.useState(15);
  const [cancelReason, setCancelReason] = React.useState('');
  const [showCancelForm, setShowCancelForm] = React.useState(false);

  const loadEventData = React.useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const evt = await eventsApi.getById(eventId);
      setEvent(evt);
      setEditTitle(evt.title);
      setEditDescription(evt.description);
      setEditMaxAttendees(evt.maxAttendees);

      const [rsvpList, hobbyData] = await Promise.all([
        eventsApi.listRsvps(eventId).catch(() => []),
        evt.hobbyId ? hobbiesApi.getById(evt.hobbyId).catch(() => null) : Promise.resolve(null),
      ]);
      setRsvps(rsvpList);
      setHobby(hobbyData);

      if (isAuthenticated) {
        try {
          const mine = await eventsApi.getMyRsvp(eventId);
          setMyRsvp(mine.rsvp?.status || null);
        } catch {
          setMyRsvp(null);
        }
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Event could not be found'));
    } finally {
      setLoading(false);
    }
  }, [eventId, isAuthenticated]);

  React.useEffect(() => {
    loadEventData();
  }, [loadEventData]);

  const handleRsvp = async (status: RsvpStatus) => {
    if (!isAuthenticated) {
      setActionMsg({ type: 'error', text: 'Please log in to submit an RSVP.' });
      return;
    }
    setRsvpBusy(true);
    setActionMsg(null);
    try {
      const res = await eventsApi.submitRsvp(eventId, status);
      setEvent(res.event);
      setMyRsvp(res.rsvp.status);
      const updatedList = await eventsApi.listRsvps(eventId).catch(() => rsvps);
      setRsvps(updatedList);
      setActionMsg({ type: 'success', text: `RSVP recorded as ${status}.` });
    } catch (err) {
      setActionMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to update RSVP') });
    } finally {
      setRsvpBusy(false);
    }
  };

  const handleDeleteRsvp = async () => {
    setRsvpBusy(true);
    setActionMsg(null);
    try {
      const res = await eventsApi.deleteRsvp(eventId);
      setEvent(res.event);
      setMyRsvp(null);
      const updatedList = await eventsApi.listRsvps(eventId).catch(() => rsvps);
      setRsvps(updatedList);
      setActionMsg({ type: 'success', text: 'Your RSVP has been removed.' });
    } catch (err) {
      setActionMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to cancel RSVP') });
    } finally {
      setRsvpBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await eventsApi.update(eventId, {
        title: editTitle,
        description: editDescription,
        maxAttendees: editMaxAttendees,
      });
      setEvent(updated);
      setEditing(false);
      setActionMsg({ type: 'success', text: 'Event updated in PostgreSQL.' });
    } catch (err) {
      setActionMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to update event') });
    }
  };

  const handleCancelEvent = async () => {
    try {
      const cancelled = await eventsApi.cancel(eventId, cancelReason.trim() || undefined);
      setEvent(cancelled);
      setShowCancelForm(false);
      setActionMsg({
        type: 'success',
        text: 'Event cancelled and attendee cancellation notices dispatched via RabbitMQ.',
      });
    } catch (err) {
      setActionMsg({ type: 'error', text: extractErrorMessage(err, 'Failed to cancel event') });
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto max-w-5xl px-4 py-16 text-center text-xs text-zinc-400">
        Loading event details...
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-16 text-center space-y-3">
        <p className="text-sm font-semibold text-red-400">{error || 'Event not found'}</p>
        <Link href="/events" className="inline-block text-xs text-green-400 hover:underline">
          ← Back to Events
        </Link>
      </div>
    );
  }

  const spotsLeft = event.maxAttendees - event.currentAttendees;
  const isFull = spotsLeft <= 0;
  const isCancelled = event.status === 'CANCELLED';
  const capacityPercent = (event.currentAttendees / (event.maxAttendees || 1)) * 100;
  const canManage = isAuthenticated && (user?.id === event.organizerId || isSuperuser);

  return (
    <div className="container mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-10">
      <Link
        href="/events"
        className="inline-flex items-center space-x-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Events</span>
      </Link>

      {actionMsg && (
        <div
          className={`flex items-center justify-between rounded border px-4 py-3 text-xs ${
            actionMsg.type === 'success'
              ? 'border-green-700 bg-green-950/40 text-green-300'
              : 'border-red-800 bg-red-950/40 text-red-300'
          }`}
        >
          <span className="flex items-center space-x-2">
            {actionMsg.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-green-400" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-400" />
            )}
            <span>{actionMsg.text}</span>
          </span>
          <button onClick={() => setActionMsg(null)} className="text-zinc-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Main Details (2 cols) */}
        <div className="space-y-6 lg:col-span-2">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {hobby ? (
                <Link href={`/hobbies/${hobby._id}`}>
                  <Badge variant="default" className="text-xs hover:bg-green-700">
                    {hobby.name}
                  </Badge>
                </Link>
              ) : (
                <Badge variant="default" className="text-xs">
                  Community Event
                </Badge>
              )}
              <Badge
                variant="outline"
                className={`text-xs font-mono ${
                  isCancelled
                    ? 'border-red-800 bg-red-950 text-red-400'
                    : 'border-zinc-800 text-zinc-300'
                }`}
              >
                Status: {event.status}
              </Badge>
              {event.averageRating > 0 && (
                <Badge variant="outline" className="border-zinc-800 text-xs text-zinc-200">
                  <Star className="mr-1 h-3 w-3 fill-green-500 text-green-500" />
                  {event.averageRating.toFixed(1)}
                </Badge>
              )}
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {event.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
              <span className="flex items-center">
                <Calendar className="mr-1.5 h-4 w-4 text-green-400" />
                {new Date(event.startDate).toLocaleDateString(undefined, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </span>
              <span className="flex items-center">
                <Clock className="mr-1.5 h-4 w-4 text-green-400" />
                {new Date(event.startDate).toLocaleTimeString(undefined, {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                {event.endDate
                  ? ` – ${new Date(event.endDate).toLocaleTimeString(undefined, {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}`
                  : ''}
              </span>
            </div>
          </div>

          {/* Organizer Management Controls */}
          {canManage && !isCancelled && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-green-400">
                  Organizer Controls
                </span>
                <div className="flex space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditing(!editing)}
                    className="h-7 border-zinc-800 text-xs"
                  >
                    <Edit3 className="mr-1 h-3 w-3" />
                    {editing ? 'Close Editor' : 'Edit Event'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowCancelForm(!showCancelForm)}
                    className="h-7 border-red-900/70 text-xs text-red-400 hover:bg-red-950"
                  >
                    <XCircle className="mr-1 h-3 w-3" />
                    Cancel Event
                  </Button>
                </div>
              </div>

              {editing && (
                <form onSubmit={handleSaveEdit} className="space-y-3 border-t border-zinc-800 pt-3">
                  <Input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="Event title"
                    className="text-xs"
                    required
                  />
                  <textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows={3}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-2 text-xs text-white"
                    required
                  />
                  <div className="flex items-center space-x-3">
                    <label className="text-xs text-zinc-400">Max Capacity:</label>
                    <Input
                      type="number"
                      min={Math.max(1, event.currentAttendees)}
                      value={editMaxAttendees}
                      onChange={(e) => setEditMaxAttendees(parseInt(e.target.value, 10) || 1)}
                      className="w-24 text-xs"
                    />
                    <Button type="submit" size="sm" className="bg-green-600 text-xs text-white">
                      Save Changes
                    </Button>
                  </div>
                </form>
              )}

              {showCancelForm && (
                <div className="space-y-2 border-t border-zinc-800 pt-3">
                  <Input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Optional reason for cancellation (notifies RSVPs)..."
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={handleCancelEvent}
                    className="bg-red-600 text-xs text-white hover:bg-red-700"
                  >
                    Confirm Event Cancellation
                  </Button>
                </div>
              )}
            </div>
          )}

          <Separator className="bg-zinc-800" />

          {/* Description */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
              About This Event
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300 whitespace-pre-line">
              {event.description}
            </p>
          </div>

          <Separator className="bg-zinc-800" />

          {/* Location Details */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
              Meeting Location
            </h2>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4">
              <div className="flex items-start space-x-3">
                <MapPin className="mt-0.5 h-4 w-4 text-green-400" />
                <div>
                  <p className="text-sm font-semibold text-white">{event.city}</p>
                  <p className="text-xs text-zinc-400">{event.address}</p>
                  <p className="mt-1 font-mono text-[11px] text-zinc-500">
                    Coordinates: {event.latitude.toFixed(4)}, {event.longitude.toFixed(4)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <Separator className="bg-zinc-800" />

          {/* Attendees Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
                RSVPs ({rsvps.length})
              </h2>
              <span className="text-xs text-zinc-500">ACID Capacity Bound</span>
            </div>

            {rsvps.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No RSVPs recorded yet. Claim the first spot!
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {rsvps.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-900 p-2"
                  >
                    <div className="flex items-center space-x-2 min-w-0">
                      <Avatar className="h-7 w-7 border border-zinc-700 bg-zinc-800">
                        <AvatarFallback className="text-[10px] text-zinc-200 font-mono">
                          {r.userId.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate font-mono text-[11px] text-zinc-300">
                        {r.userId.slice(0, 8)}
                      </span>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-mono ${
                        r.status === 'GOING'
                          ? 'border-green-700 text-green-400'
                          : 'border-zinc-700 text-zinc-400'
                      }`}
                    >
                      {r.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right RSVP Widget (1 col) */}
        <div className="space-y-4">
          <Card className="sticky top-20 border-zinc-800 bg-zinc-950">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">RSVP Confirmation</CardTitle>
              <CardDescription className="text-xs">
                Real-time capacity tracking with PostgreSQL row-level locks
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-900 p-3">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Attendees</span>
                  <span className="font-mono font-semibold text-white">
                    {event.currentAttendees} / {event.maxAttendees}
                  </span>
                </div>
                <Progress
                  value={capacityPercent}
                  indicatorColor={isFull || isCancelled ? 'bg-red-500' : 'bg-green-500'}
                />
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-500">Ceiling: {event.maxAttendees}</span>
                  {isCancelled ? (
                    <span className="font-semibold text-red-400">Cancelled</span>
                  ) : isFull ? (
                    <span className="font-semibold text-red-400">Sold Out</span>
                  ) : (
                    <span className="font-semibold text-green-400">
                      {spotsLeft} spots available
                    </span>
                  )}
                </div>
              </div>

              {/* RSVP Action Buttons */}
              <div className="space-y-2">
                {!isAuthenticated ? (
                  <Link href="/login" className="block">
                    <Button className="w-full bg-green-600 text-xs font-semibold text-white hover:bg-green-700">
                      Log In to RSVP
                    </Button>
                  </Link>
                ) : isCancelled ? (
                  <div className="rounded border border-red-900 bg-red-950/30 p-3 text-center text-xs text-red-400">
                    This event has been cancelled.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {myRsvp && (
                      <div className="flex items-center space-x-2 rounded-md border border-green-800 bg-green-950 p-3 text-xs text-green-400">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Current RSVP Status: {myRsvp}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        onClick={() => handleRsvp('GOING')}
                        disabled={rsvpBusy || (isFull && myRsvp !== 'GOING')}
                        className="bg-green-600 text-xs font-semibold text-white hover:bg-green-700 disabled:bg-zinc-800 disabled:text-zinc-500"
                      >
                        {myRsvp === 'GOING' ? '✓ Going' : 'Going'}
                      </Button>
                      <Button
                        variant="outline"
                        disabled={rsvpBusy}
                        onClick={() => handleRsvp('MAYBE')}
                        className="border-zinc-800 bg-zinc-900 text-xs text-zinc-300 hover:text-white"
                      >
                        {myRsvp === 'MAYBE' ? '✓ Maybe' : 'Maybe'}
                      </Button>
                    </div>
                    {myRsvp && (
                      <Button
                        variant="outline"
                        disabled={rsvpBusy}
                        onClick={handleDeleteRsvp}
                        className="w-full border-red-900 text-xs text-red-400 hover:bg-red-950 hover:text-red-300"
                      >
                        Cancel RSVP
                      </Button>
                    )}
                  </div>
                )}
              </div>

              <div className="border-t border-zinc-900 pt-3 text-[11px] text-zinc-500">
                <p>• Confirmation & cancellation alerts dispatched via RabbitMQ</p>
                <p className="mt-1">• Protected by PostgreSQL transactional capacity bounds</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Separator className="bg-zinc-800" />

      {/* Ratings & Reviews Section for this Event */}
      <ReviewsSection targetId={event.id} targetType="EVENT" targetName={event.title} />
    </div>
  );
}
