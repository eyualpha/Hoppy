'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, AlertCircle, CheckCircle2 } from 'lucide-react';

import { authApi, extractErrorMessage } from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

export default function LoginPage() {
  const router = useRouter();
  const { setAuth, loginAsSuperuser } = useAuthStore();

  const [email, setEmail] = React.useState('eyu.ashenafi@hoppy.io');
  const [password, setPassword] = React.useState('Password123!');
  const [loading, setLoading] = React.useState(false);
  const [superLoading, setSuperLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const data = await authApi.login({ email, password });
      setAuth(data.user, data.accessToken, data.refreshToken);
      if (data.user.username === 'eyu_ashenafi') {
        router.push('/admin');
      } else {
        router.push('/');
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password'));
    } finally {
      setLoading(false);
    }
  };

  const handleQuickSuperuser = async () => {
    setSuperLoading(true);
    const success = await loginAsSuperuser();
    setSuperLoading(false);
    if (success) {
      router.push('/admin');
    } else {
      setEmail('eyu.ashenafi@hoppy.io');
      setPassword('Password123!');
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
          <CardTitle className="text-xl font-bold text-white">Log in to your account</CardTitle>
          <CardDescription className="text-xs">
            Access your RSVPs, personalized recommendations, and hosted events
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleLogin} className="space-y-4">
            {error && (
              <div className="flex items-center space-x-2 rounded border border-red-800 bg-red-950/40 p-3 text-xs text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}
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

            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-zinc-800" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase">
                <span className="bg-zinc-950 px-2 text-zinc-500">Superuser Access</span>
              </div>
            </div>

            <Button
              type="button"
              onClick={handleQuickSuperuser}
              disabled={superLoading}
              variant="outline"
              className="w-full border-green-500/30 bg-zinc-900 text-xs font-semibold text-green-400 hover:bg-zinc-800 hover:text-green-300"
            >
              {superLoading ? 'Authenticating...' : 'Sign In as Superuser (eyu_ashenafi)'}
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
