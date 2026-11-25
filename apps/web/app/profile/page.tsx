'use client';

import * as React from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle2, Heart, Plus, Save, Sparkles, User } from 'lucide-react';

import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';

const AVAILABLE_TAGS = [
  'bouldering',
  'rock climbing',
  'photography',
  'pottery',
  'sourdough baking',
  'trail running',
  'tabletop games',
  'yoga',
  'cycling',
  'urban gardening',
  'culinary arts',
  'hiking',
];

export default function ProfilePage() {
  const { user, updateUser, isAuthenticated } = useAuthStore();
  const [selectedInterests, setSelectedInterests] = React.useState<string[]>([
    'bouldering',
    'photography',
    'sourdough baking',
  ]);
  const [saved, setSaved] = React.useState(false);

  const toggleInterest = (tag: string) => {
    if (selectedInterests.includes(tag)) {
      setSelectedInterests(selectedInterests.filter((t) => t !== tag));
    } else {
      setSelectedInterests([...selectedInterests, tag]);
    }
  };

  const handleSave = () => {
    updateUser({ interests: selectedInterests });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8 sm:px-6">
      {/* Profile Header */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-6">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <Avatar className="h-16 w-16 border border-zinc-700 bg-zinc-900">
            <AvatarFallback className="text-lg font-bold text-green-400">
              {user ? user.username.slice(0, 2).toUpperCase() : 'ME'}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 space-y-1">
            <div className="flex items-center space-x-2">
              <h1 className="text-2xl font-bold text-white">
                {user ? user.username : 'Guest User'}
              </h1>
              <Badge variant="default" className="text-[10px]">
                Verified Member
              </Badge>
            </div>
            <p className="text-xs text-zinc-400">
              {user ? user.email : 'guest@hoppy.local'} • Member since Nov 2026
            </p>
          </div>
        </div>

        {/* User stats */}
        <div className="mt-6 grid grid-cols-3 gap-4 border-t border-zinc-900 pt-4 text-center">
          <div>
            <p className="font-mono text-xl font-bold text-white">4</p>
            <p className="text-[11px] text-zinc-500">Events Attended</p>
          </div>
          <div>
            <p className="font-mono text-xl font-bold text-green-400">2</p>
            <p className="text-[11px] text-zinc-500">Events Hosted</p>
          </div>
          <div>
            <p className="font-mono text-xl font-bold text-white">5</p>
            <p className="text-[11px] text-zinc-500">Reviews Written</p>
          </div>
        </div>
      </div>

      {/* Interest Affinities Manager (Powers Python TF-IDF Matching Engine) */}
      <div className="mt-8 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-lg font-bold text-white">Your Interest Affinities</h2>
              <Badge variant="outline" className="border-green-800 text-green-400 text-[10px]">
                Drives Python Matching Engine
              </Badge>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Select hobbies you are passionate about. When updated, RabbitMQ invalidates your Redis
              cache and re-computes your recommendation vector.
            </p>
          </div>

          <Button
            size="sm"
            onClick={handleSave}
            className="h-8 space-x-1.5 bg-green-600 px-3 text-xs text-white hover:bg-green-700"
          >
            {saved ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{saved ? 'Saved!' : 'Save Interests'}</span>
          </Button>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-5">
          <div className="flex flex-wrap gap-2">
            {AVAILABLE_TAGS.map((tag) => {
              const active = selectedInterests.includes(tag);
              return (
                <button
                  key={tag}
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
        </div>
      </div>

      {/* RSVPs Feed */}
      <div className="mt-8 space-y-4">
        <h2 className="text-lg font-bold text-white">My Upcoming RSVPs</h2>
        <Card className="border-zinc-800 bg-zinc-950">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-white">
                  Weekend Bouldering & Espresso Meetup
                </p>
                <p className="text-xs text-zinc-400">Sat, Dec 5 • Dogpatch Boulders, SF</p>
              </div>
              <Badge variant="default" className="text-xs">
                Status: GOING
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
