'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle } from 'lucide-react';

import { authApi, extractErrorMessage, matchingApi } from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const STARTER_INTERESTS = [
  'bouldering',
  'photography',
  'pottery',
  'sourdough',
  'trail running',
  'board games',
  'robotics',
  'urban gardening',
];

export default function RegisterPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [username, setUsername] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [interests, setInterests] = React.useState<string[]>(['photography', 'bouldering']);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const toggleInterest = (tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const result = await authApi.register({
        username,
        email,
        password,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        interests,
      });
      setAuth(result.user, result.accessToken, result.refreshToken);
      await matchingApi.updateInterests(result.user.id, interests).catch(() => {});
      router.push('/profile');
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          'Registration failed. Ensure password has uppercase, lowercase, number, and symbol (@$!%*?&).',
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto flex min-h-[calc(100vh-8rem)] max-w-md items-center px-4 py-12">
      <Card className="w-full border-zinc-800 bg-zinc-950">
        <CardHeader className="text-center">
          <div className="mx-auto flex items-center space-x-2 pb-2">
            <span className="font-mono text-xl font-black text-white">HOPPY</span>
            <span className="h-2 w-2 rounded-full bg-green-500" />
          </div>
          <CardTitle className="text-xl font-bold text-white">Create your account</CardTitle>
          <CardDescription className="text-xs">
            Join the community and discover events matched to your interests
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleRegister} className="space-y-4">
            {error && (
              <div className="flex items-start space-x-2 rounded border border-red-800 bg-red-950/40 p-3 text-xs text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">First Name</label>
                <Input
                  placeholder="Sam"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300">Last Name</label>
                <Input
                  placeholder="Lee"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Username</label>
              <Input
                placeholder="e.g. climber_sam"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Email Address</label>
              <Input
                type="email"
                placeholder="sam@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Password</label>
              <Input
                type="password"
                placeholder="8+ chars with upper, lower, digit & @$!%*?&"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Starter Interests</label>
              <div className="flex flex-wrap gap-1.5">
                {STARTER_INTERESTS.map((tag) => {
                  const active = interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleInterest(tag)}
                      className={`rounded px-2 py-1 text-[10px] font-medium transition-colors ${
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

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-green-600 text-xs font-semibold text-white hover:bg-green-700"
            >
              {loading ? 'Creating Account...' : 'Sign Up'}
            </Button>

            <div className="pt-2 text-center text-xs text-zinc-400">
              Already have an account?{' '}
              <Link href="/login" className="text-green-400 hover:underline">
                Log in
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
