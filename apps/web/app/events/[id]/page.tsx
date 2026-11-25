'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Share2,
  ShieldAlert,
  Star,
  Users,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';

export default function EventDetailPage() {
  const params = useParams();
  const eventId = params.id as string;

  // Real-time optimistic RSVP state
  const [rsvpStatus, setRsvpStatus] = React.useState<'NONE' | 'GOING' | 'MAYBE'>('NONE');
  const [currentAttendees, setCurrentAttendees] = React.useState(12);
  const maxAttendees = 15;

  const handleRsvp = (status: 'GOING' | 'MAYBE') => {
    if (rsvpStatus === status) return;
    if (status === 'GOING' && rsvpStatus !== 'GOING') {
      setCurrentAttendees((prev) => Math.min(prev + 1, maxAttendees));
    } else if (rsvpStatus === 'GOING' && status !== 'GOING') {
      setCurrentAttendees((prev) => Math.max(prev - 1, 0));
    }
    setRsvpStatus(status);
  };

  const handleCancelRsvp = () => {
    if (rsvpStatus === 'GOING') {
      setCurrentAttendees((prev) => Math.max(prev - 1, 0));
    }
    setRsvpStatus('NONE');
  };

  const spotsLeft = maxAttendees - currentAttendees;
  const isFull = spotsLeft <= 0;
  const capacityPercent = (currentAttendees / maxAttendees) * 100;

  return (
    <div className="container mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Back button */}
      <Link
        href="/events"
        className="mb-6 inline-flex items-center space-x-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Events</span>
      </Link>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Main Details (2 cols) */}
        <div className="space-y-6 lg:col-span-2">
          {/* Header Info */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <Badge variant="default" className="text-xs">
                Climbing
              </Badge>
              <Badge variant="outline" className="border-zinc-800 text-zinc-400 text-xs">
                Status: PUBLISHED
              </Badge>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Weekend Bouldering & Espresso Meetup
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
              <span className="flex items-center">
                <Calendar className="mr-1.5 h-4 w-4 text-green-400" />
                Saturday, December 5, 2026
              </span>
              <span className="flex items-center">
                <Clock className="mr-1.5 h-4 w-4 text-green-400" />
                10:00 AM – 1:00 PM PST
              </span>
            </div>
          </div>

          <Separator className="bg-zinc-800" />

          {/* Description */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
              About This Event
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300">
              Join us for a friendly bouldering session at Dogpatch Boulders! Whether you are
              climbing your first V0 or projecting V7, this meetup is designed to share beta,
              encourage each other on problems, and build community.
            </p>
            <p className="text-sm leading-relaxed text-zinc-300">
              After climbing for two hours, we will head around the corner to grab pour-overs and
              espresso. Day passes and shoe rentals are available at the front desk if needed.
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
                  <p className="text-sm font-semibold text-white">Dogpatch Boulders</p>
                  <p className="text-xs text-zinc-400">2570 3rd St, San Francisco, CA 94107</p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Coordinates: 37.7584° N, 122.3882° W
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
                Confirmed Attendees ({currentAttendees})
              </h2>
              <span className="text-xs text-zinc-500">ACID Capacity Bound</span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {['alex_climber (Host)', 'sarah_v4', 'marcus_p', 'elena_b', 'david_k', 'nina_m'].map(
                (name, i) => (
                  <div
                    key={name}
                    className="flex items-center space-x-2 rounded-md border border-zinc-800 bg-zinc-900 p-2"
                  >
                    <Avatar className="h-7 w-7 border border-zinc-700 bg-zinc-800">
                      <AvatarFallback className="text-[10px] text-zinc-200">
                        {name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate text-xs font-medium text-zinc-300">{name}</span>
                  </div>
                ),
              )}
            </div>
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
              {/* Capacity Progress */}
              <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-900 p-3">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Attendees</span>
                  <span className="font-mono font-semibold text-white">
                    {currentAttendees} / {maxAttendees}
                  </span>
                </div>
                <Progress
                  value={capacityPercent}
                  indicatorColor={isFull ? 'bg-red-500' : 'bg-green-500'}
                />
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-500">Ceiling: 15 participants</span>
                  {isFull ? (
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
                {rsvpStatus === 'GOING' ? (
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2 rounded-md border border-green-800 bg-green-950 p-3 text-xs text-green-400">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>You are registered for this event!</span>
                    </div>
                    <Button
                      variant="outline"
                      onClick={handleCancelRsvp}
                      className="w-full border-red-900 text-xs text-red-400 hover:bg-red-950 hover:text-red-300"
                    >
                      Cancel RSVP
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      onClick={() => handleRsvp('GOING')}
                      disabled={isFull}
                      className="bg-green-600 text-xs font-semibold text-white hover:bg-green-700 disabled:bg-zinc-800 disabled:text-zinc-500"
                    >
                      Going
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => handleRsvp('MAYBE')}
                      className="border-zinc-800 bg-zinc-900 text-xs text-zinc-300 hover:text-white"
                    >
                      Maybe
                    </Button>
                  </div>
                )}
              </div>

              <div className="border-t border-zinc-900 pt-3 text-[11px] text-zinc-500">
                <p>• Cancellation notices will be dispatched via RabbitMQ</p>
                <p className="mt-1">• Free community event, no fees required</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
