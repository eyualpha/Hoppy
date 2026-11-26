'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Calendar, Compass, Layers, LogOut, Plus, Search, User, Bell, ShieldCheck } from 'lucide-react';

import { useAuthStore } from '@/store/auth.store';
import { notificationsApi } from '@/lib/api/hoppy';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export function Header() {
  const pathname = usePathname();
  const { user, isAuthenticated, logout, initSession } = useAuthStore();
  const [dropdownOpen, setDropdownOpen] = React.useState(false);
  const [unreadCount, setUnreadCount] = React.useState(0);

  React.useEffect(() => {
    initSession();
  }, [initSession]);

  React.useEffect(() => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      return;
    }
    let mounted = true;
    notificationsApi
      .list({ page: 1, limit: 1, isRead: false })
      .then((res) => {
        if (mounted) setUnreadCount(res.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, pathname]);

  const isSuper = user?.username === 'eyu_ashenafi' || user?.role === 'superuser' || user?.role === 'admin';

  const navLinks = [
    { href: '/', label: 'Discover', icon: Compass },
    { href: '/events', label: 'Events', icon: Calendar },
    { href: '/hobbies', label: 'Hobbies', icon: Layers },
    ...(isSuper
      ? [
          {
            href: '/admin',
            label: 'Admin',
            icon: ShieldCheck,
            badge: 'SUPERUSER',
          },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b border-zinc-800 bg-zinc-950/95 backdrop-blur-sm">
      <div className="container mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Brand Logo */}
        <div className="flex items-center space-x-8">
          <Link href="/" className="flex items-center space-x-2">
            <span className="font-mono text-xl font-black tracking-wider text-white">HOPPY</span>
            <span className="inline-block h-2 w-2 rounded-full bg-green-500" />
            <Badge
              variant="outline"
              className="hidden text-[10px] uppercase tracking-widest text-zinc-400 sm:inline-flex"
            >
              v1.0
            </Badge>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center space-x-1 md:flex">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const isActive =
                link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`flex items-center space-x-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-zinc-900 text-green-400 border border-zinc-800'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{link.label}</span>
                  {'badge' in link && (
                    <span className="rounded bg-green-500/10 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-green-400 border border-green-500/20">
                      {link.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right Section: Actions & Auth */}
        <div className="flex items-center space-x-3">
          {/* Quick Search */}
          <Link href="/events">
            <Button
              variant="outline"
              size="sm"
              className="hidden h-9 items-center space-x-2 border-zinc-800 bg-zinc-900 text-xs text-zinc-400 hover:text-zinc-100 sm:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search events & hobbies...</span>
              <kbd className="ml-2 rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                ⌘K
              </kbd>
            </Button>
          </Link>

          {/* Create Event CTA */}
          <Link href="/events/create">
            <Button
              size="sm"
              className="h-9 space-x-1.5 bg-green-600 px-3.5 text-xs font-semibold text-white hover:bg-green-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Create Event</span>
            </Button>
          </Link>

          {/* Notifications Bell */}
          <Link href="/notifications">
            <Button
              variant="outline"
              size="icon"
              className="relative h-9 w-9 border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-green-600 px-1 font-mono text-[9px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : (
                isAuthenticated && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-green-500" />
                )
              )}
            </Button>
          </Link>

          {/* User Auth State */}
          {isAuthenticated && user ? (
            <div className="relative">
              <button
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center space-x-2 rounded-full focus:outline-none focus:ring-1 focus:ring-green-500"
              >
                <Avatar className="h-9 w-9 border border-zinc-800 bg-zinc-900">
                  <AvatarImage src={user.avatarUrl || undefined} alt={user.username} />
                  <AvatarFallback className="bg-zinc-800 text-xs text-zinc-200">
                    {user.username.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-md border border-zinc-800 bg-zinc-900 p-1.5 shadow-xl">
                  <div className="border-b border-zinc-800 px-3 py-2">
                    <p className="text-xs font-semibold text-white">{user.username}</p>
                    <p className="truncate text-xs text-zinc-400">{user.email}</p>
                  </div>
                  <div className="py-1">
                    {isSuper && (
                      <Link
                        href="/admin"
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between rounded px-3 py-1.5 text-xs text-green-400 hover:bg-zinc-800 hover:text-green-300"
                      >
                        <div className="flex items-center space-x-2">
                          <ShieldCheck className="h-3.5 w-3.5 text-green-400" />
                          <span className="font-semibold">Admin Dashboard</span>
                        </div>
                        <span className="rounded bg-green-500/10 px-1 py-0.2 text-[9px] font-bold text-green-400">
                          ROOT
                        </span>
                      </Link>
                    )}
                    <Link
                      href="/notifications"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center justify-between rounded px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <div className="flex items-center space-x-2">
                        <Bell className="h-3.5 w-3.5 text-zinc-400" />
                        <span>Notifications</span>
                      </div>
                      {unreadCount > 0 && (
                        <span className="rounded bg-green-950 px-1.5 py-0.5 font-mono text-[9px] font-bold text-green-400">
                          {unreadCount}
                        </span>
                      )}
                    </Link>
                    <Link
                      href="/profile"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center space-x-2 rounded px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <User className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Profile & Interests</span>
                    </Link>
                    <Link
                      href="/profile"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center space-x-2 rounded px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <Calendar className="h-3.5 w-3.5 text-zinc-400" />
                      <span>My RSVPs</span>
                    </Link>
                  </div>
                  <div className="border-t border-zinc-800 pt-1">
                    <button
                      onClick={() => {
                        logout();
                        setDropdownOpen(false);
                      }}
                      className="flex w-full items-center space-x-2 rounded px-3 py-1.5 text-xs text-red-400 hover:bg-zinc-800 hover:text-red-300"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center space-x-2">
              <Link href="/login">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 border-zinc-800 bg-zinc-900 text-xs text-zinc-300 hover:text-white"
                >
                  Log In
                </Button>
              </Link>
              <Link href="/register">
                <Button
                  size="sm"
                  className="h-9 bg-white text-xs font-semibold text-black hover:bg-zinc-200"
                >
                  Sign Up
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
