'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Bell,
  Calendar,
  Check,
  CheckCheck,
  LogIn,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';

import {
  extractErrorMessage,
  NotificationItem,
  notificationsApi,
  NotificationType,
} from '@/lib/api/hoppy';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

export default function NotificationsPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuthStore();

  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [filter, setFilter] = React.useState<'all' | 'unread'>('all');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const loadNotifications = React.useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await notificationsApi.list({
        page: 1,
        limit: 50,
        ...(filter === 'unread' ? { isRead: false } : {}),
      });
      setNotifications(res.notifications || []);
      setUnreadCount(res.unreadCount || 0);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load notifications inbox'));
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, filter]);

  React.useEffect(() => {
    if (!authLoading) {
      loadNotifications();
    }
  }, [authLoading, loadNotifications]);

  const handleMarkRead = async (id: string) => {
    try {
      setBusyId(id);
      await notificationsApi.markRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to mark notification read'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      setBusyId('all');
      await notificationsApi.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to mark all as read'));
    } finally {
      setBusyId(null);
    }
  };

  const getTypeIcon = (type: NotificationType) => {
    switch (type) {
      case 'EVENT_REMINDER':
        return <Calendar className="h-4 w-4 text-green-400" />;
      case 'EVENT_CANCELLED':
        return <XCircle className="h-4 w-4 text-red-400" />;
      case 'NEW_RECOMMENDATION':
        return <Sparkles className="h-4 w-4 text-green-400" />;
      default:
        return <Bell className="h-4 w-4 text-green-400" />;
    }
  };

  if (!authLoading && !isAuthenticated) {
    return (
      <div className="container mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-green-400">
          <Bell className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-white">Notification Inbox</h1>
        <p className="mt-2 text-xs text-zinc-400">
          Sign in to view your real-time event reminders, RSVP confirmations, and match alerts.
        </p>
        <div className="mt-6 flex justify-center space-x-3">
          <Link href="/login">
            <Button className="bg-green-600 text-xs font-semibold text-white hover:bg-green-700">
              <LogIn className="mr-1.5 h-3.5 w-3.5" />
              Log In
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-800 pb-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-3xl font-extrabold tracking-tight text-white">Notifications</h1>
            {unreadCount > 0 && (
              <Badge className="border-green-600 bg-green-950 font-mono text-xs text-green-400">
                {unreadCount} unread
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Async delivery powered by RabbitMQ exchanges and Notification Service MongoDB inbox
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadNotifications}
            disabled={loading}
            className="h-8 border-zinc-800 bg-zinc-900 text-xs text-zinc-300"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0 || busyId === 'all'}
            className="h-8 bg-green-600 text-xs font-semibold text-white hover:bg-green-700 disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            <CheckCheck className="mr-1.5 h-3.5 w-3.5" />
            Mark All Read
          </Button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="my-5 flex space-x-2">
        <button
          onClick={() => setFilter('all')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            filter === 'all'
              ? 'border border-green-700 bg-green-950 text-green-300'
              : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
          }`}
        >
          All Alerts
        </button>
        <button
          onClick={() => setFilter('unread')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            filter === 'unread'
              ? 'border border-green-700 bg-green-950 text-green-300'
              : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
          }`}
        >
          Unread Only
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-800 bg-red-950/30 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* List */}
      <div className="space-y-3">
        {loading ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-10 text-center text-xs text-zinc-500">
            Fetching notification inbox...
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-12 text-center">
            <Bell className="mx-auto h-8 w-8 text-zinc-700" />
            <p className="mt-3 text-sm font-semibold text-zinc-300">
              {filter === 'unread' ? 'All caught up! No unread notifications.' : 'No notifications yet.'}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Events you join or updates from organizers will appear here.
            </p>
          </div>
        ) : (
          notifications.map((n) => (
            <Card
              key={n._id}
              className={`border transition-colors ${
                n.isRead
                  ? 'border-zinc-800 bg-zinc-950/60'
                  : 'border-green-800/70 bg-zinc-950'
              }`}
            >
              <CardContent className="flex items-start justify-between gap-4 p-4">
                <div className="flex items-start space-x-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900">
                    {getTypeIcon(n.type)}
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">{n.title}</span>
                      <Badge variant="outline" className="border-zinc-800 font-mono text-[10px] text-zinc-400">
                        {n.type}
                      </Badge>
                      {!n.isRead && (
                        <span className="h-2 w-2 rounded-full bg-green-500" />
                      )}
                    </div>
                    <p className="text-xs text-zinc-300">{n.message}</p>
                    <p className="font-mono text-[10px] text-zinc-500">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                {!n.isRead && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleMarkRead(n._id)}
                    disabled={busyId === n._id}
                    className="h-7 shrink-0 border-zinc-800 bg-zinc-900 text-[11px] text-zinc-200 hover:border-green-700 hover:text-green-400"
                  >
                    <Check className="mr-1 h-3 w-3" />
                    Mark Read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
