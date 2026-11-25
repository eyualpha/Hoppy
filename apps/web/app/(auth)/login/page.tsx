'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';

import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

export default function LoginPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [email, setEmail] = React.useState('user@hoppy.local');
  const [password, setPassword] = React.useState('HoppyPass123!');
  const [loading, setLoading] = React.useState(false);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    setTimeout(() => {
      setAuth(
        {
          id: 'usr-demo-123',
          email,
          username: email.split('@')[0],
          createdAt: new Date().toISOString(),
        },
        'mock-jwt-access-token-hoppy',
      );
      setLoading(false);
      router.push('/');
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
          <CardTitle className="text-xl font-bold text-white">Log in to your account</CardTitle>
          <CardDescription className="text-xs">
            Access your RSVPs, personalized recommendations, and hosted events
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Email Address</label>
              <Input
                type="email"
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
              {loading ? 'Logging in...' : 'Log In'}
            </Button>

            <div className="text-center text-xs text-zinc-400 pt-2">
              Don&apos;t have an account?{' '}
              <Link href="/register" className="text-green-400 hover:underline">
                Sign up
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
