'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

export default function RegisterPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [username, setUsername] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    setTimeout(() => {
      setAuth(
        {
          id: `usr-${Date.now()}`,
          email,
          username,
          createdAt: new Date().toISOString(),
        },
        'mock-jwt-access-token-hoppy',
      );
      setLoading(false);
      router.push('/profile');
    }, 400);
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
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Username</label>
              <Input
                placeholder="e.g. climber_sam"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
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
                placeholder="At least 8 characters with numbers & symbols"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="text-xs"
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-green-600 text-xs font-semibold text-white hover:bg-green-700"
            >
              {loading ? 'Creating Account...' : 'Sign Up'}
            </Button>

            <div className="text-center text-xs text-zinc-400 pt-2">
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
