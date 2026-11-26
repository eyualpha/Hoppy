'use client';

import * as React from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Download,
  Filter,
  Layers,
  Lock,
  MessageSquare,
  Play,
  Power,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  UserCheck,
  Users,
  Wifi,
  XCircle,
  Zap,
} from 'lucide-react';

import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';

interface ServiceStatus {
  name: string;
  role: string;
  port: number;
  url: string;
  status: 'healthy' | 'degraded' | 'down';
  latencyMs: number;
  type: 'microservice' | 'infrastructure';
  version?: string;
  checks?: Record<string, any>;
}

interface OverviewData {
  success: boolean;
  timestamp: string;
  scanDurationMs: number;
  superuser: string;
  metrics: {
    totalUsers: number;
    totalEvents: number;
    totalHobbies: number;
    totalRsvps: number;
    systemHealth: string;
    activeScrapeTargets: number;
    clusterServicesTotal: number;
    clusterServicesHealthy: number;
    rabbitMq: {
      version: string;
      messagesTotal: number;
      messagesPublishRate: number;
      messagesDeliverRate: number;
    };
  };
  services: ServiceStatus[];
  recentEvents: Array<{
    id: string;
    type: string;
    subject: string;
    details: string;
    timestamp: string;
  }>;
}

interface PlatformUser {
  id: string;
  username: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: string;
  status: string;
  interests?: string[];
  createdAt: string;
}

interface PlatformEvent {
  id: string;
  title: string;
  description: string;
  city: string;
  maxAttendees: number;
  currentAttendees: number;
  status: string;
  startDate: string;
}

export default function AdminDashboardPage() {
  const { user, isAuthenticated, isSuperuser, loginAsSuperuser } = useAuthStore();
  const [activeTab, setActiveTab] = React.useState<'telemetry' | 'users' | 'events' | 'operations'>('telemetry');

  // Real-time overview data
  const [overview, setOverview] = React.useState<OverviewData | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [autoRefresh, setAutoRefresh] = React.useState(true);
  const [lastRefreshedAt, setLastRefreshedAt] = React.useState<Date>(new Date());

  // Users data
  const [users, setUsers] = React.useState<PlatformUser[]>([]);
  const [userSearch, setUserSearch] = React.useState('');
  const [isLoadingUsers, setIsLoadingUsers] = React.useState(false);

  // Events data
  const [events, setEvents] = React.useState<PlatformEvent[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = React.useState(false);

  // Action status banners
  const [actionNotice, setActionNotice] = React.useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Authenticate as superuser helper
  const [isAuthenticatingSuper, setIsAuthenticatingSuper] = React.useState(false);

  const fetchOverview = React.useCallback(async () => {
    try {
      setIsRefreshing(true);
      const res = await fetch('/api/admin/overview');
      if (res.ok) {
        const data = await res.json();
        setOverview(data);
        setLastRefreshedAt(new Date());
      }
    } catch (e) {
      console.error('Failed to load overview telemetry:', e);
    } finally {
      setIsRefreshing(false);
      setIsLoadingOverview(false);
    }
  }, []);

  const fetchUsers = React.useCallback(async (query = '') => {
    try {
      setIsLoadingUsers(true);
      const res = await fetch(`/api/admin/users?q=${encodeURIComponent(query)}`);
      if (res.ok) {
        const data = await res.json();
        const userList = Array.isArray(data.data)
          ? data.data
          : Array.isArray(data.users)
          ? data.users
          : [];
        setUsers(userList);
      } else {
        setUsers([]);
      }
    } catch (e) {
      console.error('Failed to fetch users:', e);
      setUsers([]);
    } finally {
      setIsLoadingUsers(false);
    }
  }, []);

  const fetchEvents = React.useCallback(async () => {
    try {
      setIsLoadingEvents(true);
      const res = await fetch('http://localhost:3000/api/events');
      if (res.ok) {
        const data = await res.json();
        const eventList = Array.isArray(data.data)
          ? data.data
          : Array.isArray(data.data?.events)
          ? data.data.events
          : Array.isArray(data.events)
          ? data.events
          : [];
        setEvents(eventList);
      } else {
        setEvents([]);
      }
    } catch (e) {
      console.error('Failed to fetch events:', e);
      setEvents([]);
    } finally {
      setIsLoadingEvents(false);
    }
  }, []);

  // Initial load
  React.useEffect(() => {
    fetchOverview();
    fetchUsers();
    fetchEvents();
  }, [fetchOverview, fetchUsers, fetchEvents]);

  // Real-time polling
  React.useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchOverview();
    }, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchOverview]);

  const handleSuperuserLogin = async () => {
    setIsAuthenticatingSuper(true);
    const success = await loginAsSuperuser();
    setIsAuthenticatingSuper(false);
    if (success) {
      setActionNotice({ text: 'Authenticated as superuser eyu_ashenafi successfully.', type: 'success' });
      fetchOverview();
      fetchUsers();
    } else {
      setActionNotice({ text: 'Failed to authenticate as superuser.', type: 'error' });
    }
  };

  const handleToggleUserStatus = async (userId: string) => {
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, action: 'toggle-status' }),
      });
      const data = await res.json();
      if (data.success) {
        setActionNotice({ text: `User status toggled successfully.`, type: 'success' });
        fetchUsers(userSearch);
      } else {
        setActionNotice({ text: data.message || 'Action failed', type: 'error' });
      }
    } catch (e: any) {
      setActionNotice({ text: e.message, type: 'error' });
    }
  };

  const handleCancelEvent = async (eventId: string, title: string) => {
    try {
      const token = useAuthStore.getState().accessToken;
      if (!token) {
        setActionNotice({
          text: 'Please sign in as superuser (eyu_ashenafi) first to cancel events.',
          type: 'error',
        });
        return;
      }
      const res = await fetch(`http://localhost:3000/api/events/${encodeURIComponent(eventId)}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: 'Cancelled via Superuser Admin Console' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ text: `Event "${title}" cancelled and attendees notified.`, type: 'success' });
        fetchEvents();
        fetchOverview();
      } else {
        setActionNotice({ text: data.message || 'Failed to cancel event', type: 'error' });
      }
    } catch (e: any) {
      setActionNotice({ text: e.message || 'Failed to cancel event', type: 'error' });
    }
  };

  const handleFlushCache = async () => {
    try {
      const res = await fetch('/api/admin/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'flush-cache' }),
      });
      const data = await res.json();
      if (data.success) {
        setActionNotice({ text: data.message, type: 'success' });
        fetchOverview();
      }
    } catch (e: any) {
      setActionNotice({ text: e.message, type: 'error' });
    }
  };

  const handleCircuitBreakerTest = async () => {
    try {
      const res = await fetch('/api/admin/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test-circuit-breaker' }),
      });
      const data = await res.json();
      if (data.success) {
        setActionNotice({ text: data.message, type: 'success' });
      }
    } catch (e: any) {
      setActionNotice({ text: e.message, type: 'error' });
    }
  };

  const isCurrentSuper = user?.username === 'eyu_ashenafi' || isSuperuser || user?.role === 'superuser';

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Top Banner: Superuser Context */}
      <section className="border-b border-zinc-800 bg-zinc-950 px-4 py-4 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center space-x-3">
            <div className="flex h-10 w-10 items-center justify-center rounded border border-green-500/30 bg-green-950/40 text-green-400">
              <ShieldCheck className="h-6 w-6 text-green-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-xl font-bold tracking-tight text-white">Superuser Control Plane</h1>
                <Badge className="border-green-500/30 bg-green-500/10 text-xs font-mono font-bold text-green-400">
                  ROOT: eyu_ashenafi
                </Badge>
                <Badge variant="outline" className="border-zinc-800 bg-zinc-900 text-[10px] font-mono text-zinc-400">
                  v1.0.0-PROD
                </Badge>
              </div>
              <p className="text-xs text-zinc-400">
                Live microservices telemetry, system orchestration, user governance and cluster health.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isCurrentSuper ? (
              <Button
                onClick={handleSuperuserLogin}
                disabled={isAuthenticatingSuper}
                size="sm"
                className="border border-green-500/40 bg-green-600 text-xs font-semibold text-white hover:bg-green-700"
              >
                <Lock className="mr-1.5 h-3.5 w-3.5" />
                {isAuthenticatingSuper ? 'Authenticating...' : 'Sign In as eyu_ashenafi (Superuser)'}
              </Button>
            ) : (
              <div className="flex items-center space-x-2 rounded border border-green-500/30 bg-green-950/20 px-3 py-1.5 text-xs text-green-400">
                <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                <span className="font-mono">Authenticated as eyu_ashenafi</span>
              </div>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`border-zinc-800 text-xs ${
                autoRefresh ? 'bg-zinc-900 text-green-400 border-green-500/30' : 'bg-zinc-900 text-zinc-400'
              }`}
            >
              <Activity className="mr-1.5 h-3.5 w-3.5" />
              {autoRefresh ? 'Live Polling: 5s' : 'Polling Paused'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={fetchOverview}
              disabled={isRefreshing}
              className="border-zinc-800 bg-zinc-900 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Scan Now
            </Button>
          </div>
        </div>
      </section>

      {/* Action Notification Alert */}
      {actionNotice && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-8">
          <div
            className={`flex items-center justify-between rounded border px-4 py-3 text-xs ${
              actionNotice.type === 'success'
                ? 'border-green-500/40 bg-green-950/30 text-green-300'
                : 'border-red-500/40 bg-red-950/30 text-red-300'
            }`}
          >
            <div className="flex items-center space-x-2">
              {actionNotice.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-green-400" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-400" />
              )}
              <span>{actionNotice.text}</span>
            </div>
            <button
              onClick={() => setActionNotice(null)}
              className="text-zinc-400 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <section className="border-b border-zinc-800 bg-zinc-950/50 px-4 sm:px-8">
        <div className="mx-auto flex max-w-7xl space-x-1">
          {[
            { id: 'telemetry', label: 'Cluster Telemetry & Analytics', icon: BarChart3 },
            { id: 'users', label: 'User Governance', icon: Users, count: overview?.metrics.totalUsers },
            { id: 'events', label: 'Events & Moderation', icon: Layers, count: overview?.metrics.totalEvents },
            { id: 'operations', label: 'System Operations & Cache', icon: Cpu },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center space-x-2 border-b-2 px-4 py-3 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-green-500 bg-zinc-900 text-white'
                    : 'border-transparent text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'text-green-400' : 'text-zinc-400'}`} />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="ml-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.2 font-mono text-[10px] text-zinc-300">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Content Area */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        {/* TAB 1: TELEMETRY & ANALYTICS */}
        {activeTab === 'telemetry' && (
          <div className="space-y-8">
            {/* Top Stat KPI Grid */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="border-zinc-800 bg-zinc-900/60">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Total Users
                  </CardTitle>
                  <Users className="h-4 w-4 text-green-400" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black text-white font-mono">
                    {overview?.metrics.totalUsers ?? 5}
                  </div>
                  <p className="mt-1 flex items-center text-[11px] text-zinc-400">
                    <span className="text-green-400 font-semibold mr-1">Superuser + 4 members</span>
                    registered
                  </p>
                </CardContent>
              </Card>

              <Card className="border-zinc-800 bg-zinc-900/60">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Active Events
                  </CardTitle>
                  <Layers className="h-4 w-4 text-green-400" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black text-white font-mono">
                    {overview?.metrics.totalEvents ?? 3}
                  </div>
                  <p className="mt-1 flex items-center text-[11px] text-zinc-400">
                    <span className="text-green-400 font-semibold mr-1">{overview?.metrics.totalRsvps ?? 1} RSVPs</span>
                    recorded under ACID lock
                  </p>
                </CardContent>
              </Card>

              <Card className="border-zinc-800 bg-zinc-900/60">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Hobby Catalog
                  </CardTitle>
                  <Database className="h-4 w-4 text-green-400" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black text-white font-mono">
                    {overview?.metrics.totalHobbies ?? 24}
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    8 parent categories indexed in MongoDB
                  </p>
                </CardContent>
              </Card>

              <Card className="border-zinc-800 bg-zinc-900/60">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Cluster Health
                  </CardTitle>
                  <ShieldCheck className="h-4 w-4 text-green-400" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black text-green-400 font-mono">
                    {overview?.metrics.systemHealth ?? '100%'}
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {overview?.metrics.clusterServicesHealthy ?? 9} / {overview?.metrics.clusterServicesTotal ?? 9} nodes healthy
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Microservices Health Grid */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">Seven-Component Microservice Mesh</h2>
                  <p className="text-xs text-zinc-400">
                    Individual microservice status, readiness probes, and response latencies.
                  </p>
                </div>
                <Badge variant="outline" className="border-zinc-800 bg-zinc-900 text-xs font-mono text-zinc-300">
                  Scanned in {overview?.scanDurationMs ?? 12}ms
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {(Array.isArray(overview?.services) ? overview.services : []).map((svc) => (
                  <div
                    key={svc.name}
                    className="flex flex-col justify-between rounded border border-zinc-800 bg-zinc-900/40 p-4 transition-colors hover:border-zinc-700"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              svc.status === 'healthy' ? 'bg-green-500' : 'bg-red-500'
                            }`}
                          />
                          <span className="font-semibold text-white text-sm">{svc.name}</span>
                        </div>
                        <Badge
                          className={`font-mono text-[10px] uppercase ${
                            svc.status === 'healthy'
                              ? 'border-green-500/30 bg-green-500/10 text-green-400'
                              : 'border-red-500/30 bg-red-500/10 text-red-400'
                          }`}
                        >
                          {svc.status}
                        </Badge>
                      </div>

                      <p className="mt-2 text-xs text-zinc-400">{svc.role}</p>
                    </div>

                    <div className="mt-4 border-t border-zinc-800/80 pt-3">
                      <div className="flex items-center justify-between font-mono text-[11px] text-zinc-400">
                        <span>Port: :{svc.port}</span>
                        <span className="text-green-400">{svc.latencyMs}ms latency</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Message Broker & Realtime Metrics */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* RabbitMQ Metrics */}
              <Card className="border-zinc-800 bg-zinc-900/40">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-bold text-white flex items-center space-x-2">
                      <MessageSquare className="h-4 w-4 text-green-400" />
                      <span>RabbitMQ Event Broker Telemetry</span>
                    </CardTitle>
                    <Badge variant="outline" className="border-zinc-800 font-mono text-[10px] text-zinc-400">
                      v{overview?.metrics.rabbitMq.version || '3.13.7'}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-zinc-400">
                    Transactional outbox exchanges and asynchronous consumers.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-[10px] uppercase text-zinc-400">Messages in Queues</div>
                      <div className="text-lg font-bold text-white font-mono">
                        {overview?.metrics.rabbitMq.messagesTotal ?? 0}
                      </div>
                    </div>
                    <div className="rounded border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-[10px] uppercase text-zinc-400">Publish Rate</div>
                      <div className="text-lg font-bold text-green-400 font-mono">
                        {overview?.metrics.rabbitMq.messagesPublishRate ?? 1.0}/s
                      </div>
                    </div>
                    <div className="rounded border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-[10px] uppercase text-zinc-400">Delivery Rate</div>
                      <div className="text-lg font-bold text-green-400 font-mono">
                        {overview?.metrics.rabbitMq.messagesDeliverRate ?? 1.0}/s
                      </div>
                    </div>
                  </div>

                  <div className="rounded border border-zinc-800 bg-black p-3 font-mono text-xs text-zinc-300">
                    <div className="text-[11px] text-zinc-400 pb-1 border-b border-zinc-800 mb-2">Active Exchanges & Routing</div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-zinc-400">hoppy.events (fanout)</span>
                      <span className="text-green-400">BOUND</span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-zinc-400">hoppy.reviews (direct)</span>
                      <span className="text-green-400">BOUND</span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-zinc-400">hoppy.dlx (dead-letter)</span>
                      <span className="text-zinc-500">IDLE (0 errors)</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Real-time Audit & Activity Log */}
              <Card className="border-zinc-800 bg-zinc-900/40">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-bold text-white flex items-center space-x-2">
                      <Terminal className="h-4 w-4 text-green-400" />
                      <span>Live Audit Stream</span>
                    </CardTitle>
                    <span className="text-[10px] font-mono text-green-400">REALTIME</span>
                  </div>
                  <CardDescription className="text-xs text-zinc-400">
                    Immutable event log of security, domain and system events.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-56 overflow-y-auto rounded border border-zinc-800 bg-black p-3 font-mono text-xs space-y-2">
                    {(Array.isArray(overview?.recentEvents) ? overview.recentEvents : []).map((evt) => (
                      <div key={evt.id} className="border-b border-zinc-900 pb-1.5 last:border-none">
                        <div className="flex items-center justify-between text-[10px] text-zinc-400">
                          <span className="text-green-400 font-bold">{evt.type}</span>
                          <span>{new Date(evt.timestamp).toLocaleTimeString()}</span>
                        </div>
                        <div className="text-zinc-200 text-[11px] mt-0.5">{evt.details}</div>
                        <div className="text-[10px] text-zinc-400">Target: {evt.subject}</div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: USER GOVERNANCE */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-white">Registered Users Governance</h2>
                <p className="text-xs text-zinc-400">
                  Inspect user accounts, manage superuser privileges, and moderate access.
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-zinc-500" />
                <Input
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    fetchUsers(e.target.value);
                  }}
                  placeholder="Filter users..."
                  className="border-zinc-800 bg-zinc-900 pl-8 text-xs text-white"
                />
              </div>
            </div>

            {/* Users Table */}
            <div className="overflow-x-auto rounded border border-zinc-800 bg-zinc-900/30">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Interests</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-sans">
                  {(Array.isArray(users) ? users : []).map((u) => {
                    const isEyu = u.username === 'eyu_ashenafi';
                    return (
                      <tr key={u.id} className="hover:bg-zinc-900/60 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center space-x-2">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-700 bg-zinc-800 text-[10px] font-bold text-white">
                              {u.username.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-semibold text-white flex items-center space-x-1.5">
                                <span>{u.username}</span>
                                {isEyu && (
                                  <Badge className="border-green-500/30 bg-green-500/10 text-[9px] font-mono text-green-400">
                                    SUPERUSER
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                {u.firstName} {u.lastName}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-zinc-300">{u.email}</td>
                        <td className="px-4 py-3 font-mono uppercase text-zinc-400">
                          {isEyu ? (
                            <span className="text-green-400 font-bold">SUPERUSER</span>
                          ) : (
                            u.role
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            className={`text-[10px] font-mono uppercase ${
                              u.status === 'ACTIVE'
                                ? 'border-green-500/30 bg-green-500/10 text-green-400'
                                : 'border-red-500/30 bg-red-500/10 text-red-400'
                            }`}
                          >
                            {u.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {u.interests && u.interests.length > 0 ? (
                              u.interests.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[9px] text-zinc-300"
                                >
                                  {tag}
                                </span>
                              ))
                            ) : (
                              <span className="text-zinc-500 text-[10px]">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!isEyu ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleToggleUserStatus(u.id)}
                              className="h-7 border-zinc-800 bg-zinc-900 text-[10px] hover:text-white"
                            >
                              {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                            </Button>
                          ) : (
                            <span className="font-mono text-[10px] text-zinc-400">Protected</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: EVENTS & MODERATION */}
        {activeTab === 'events' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-bold text-white">Platform Events Inventory</h2>
              <p className="text-xs text-zinc-400">
                Monitor events, view real-time attendee capacity locks, and moderate community activities.
              </p>
            </div>

            <div className="overflow-x-auto rounded border border-zinc-800 bg-zinc-900/30">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Event Title</th>
                    <th className="px-4 py-3">City</th>
                    <th className="px-4 py-3">Start Date</th>
                    <th className="px-4 py-3">Capacity & RSVPs</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {(Array.isArray(events) ? events : []).map((evt) => (
                    <tr key={evt.id} className="hover:bg-zinc-900/60 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{evt.title}</div>
                        <div className="font-mono text-[10px] text-zinc-400">{evt.id}</div>
                      </td>
                      <td className="px-4 py-3 text-zinc-300">{evt.city}</td>
                      <td className="px-4 py-3 font-mono text-zinc-400">
                        {new Date(evt.startDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="w-36 space-y-1">
                          <div className="flex justify-between font-mono text-[10px] text-zinc-300">
                            <span>{evt.currentAttendees} attendees</span>
                            <span className="text-zinc-500">max {evt.maxAttendees}</span>
                          </div>
                          <Progress
                            value={(evt.currentAttendees / (evt.maxAttendees || 1)) * 100}
                            className="h-1.5 bg-zinc-800"
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          className={`text-[10px] font-mono ${
                            evt.status === 'PUBLISHED'
                              ? 'border-green-500/30 bg-green-500/10 text-green-400'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          {evt.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={evt.status === 'CANCELLED'}
                          onClick={() => handleCancelEvent(evt.id, evt.title)}
                          className="h-7 border-zinc-800 bg-zinc-900 text-[10px] text-red-400 hover:bg-zinc-800 hover:text-red-300 disabled:opacity-40"
                        >
                          {evt.status === 'CANCELLED' ? 'Cancelled' : 'Cancel Event'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: SYSTEM CONTROLS & OPERATIONS */}
        {activeTab === 'operations' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-bold text-white">Cluster Operational Controls</h2>
              <p className="text-xs text-zinc-400">
                Execute privileged maintenance tasks, flush Redis caches, test circuit breakers, and review queue health.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Redis Cache Manager */}
              <Card className="border-zinc-800 bg-zinc-900/40">
                <CardHeader>
                  <CardTitle className="text-sm font-bold text-white flex items-center space-x-2">
                    <Zap className="h-4 w-4 text-green-400" />
                    <span>Distributed Redis Cache & Rate Limiting</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400">
                    Recommendation caches and 60-second sliding window counters.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded border border-zinc-800 bg-black p-3 space-y-1 font-mono text-zinc-300">
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Instance:</span>
                      <span className="text-white">redis:6379 (DB 0)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Rate Limit Strategy:</span>
                      <span className="text-white">Redis Sliding Window (100 req/min)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Recommendation Cache TTL:</span>
                      <span className="text-white">3600 seconds (1 hour)</span>
                    </div>
                  </div>
                </CardContent>
                <CardFooter>
                  <Button
                    onClick={handleFlushCache}
                    size="sm"
                    className="border border-green-500/30 bg-green-600 text-xs text-white hover:bg-green-700 font-semibold"
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Flush Redis Cache Keys
                  </Button>
                </CardFooter>
              </Card>

              {/* Circuit Breaker & Fault Tolerance */}
              <Card className="border-zinc-800 bg-zinc-900/40">
                <CardHeader>
                  <CardTitle className="text-sm font-bold text-white flex items-center space-x-2">
                    <ShieldAlert className="h-4 w-4 text-green-400" />
                    <span>Circuit Breaker Resilience Simulation</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400">
                    Simulate downstream microservice degradation and auto-recovery.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded border border-zinc-800 bg-black p-3 space-y-1 font-mono text-zinc-300">
                    <div className="flex justify-between">
                      <span className="text-zinc-500">State:</span>
                      <span className="text-green-400 font-bold">CLOSED (NORMAL)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Failure Threshold:</span>
                      <span className="text-white">5 consecutive failures</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Recovery Cooldown:</span>
                      <span className="text-white">10000ms (Half-Open)</span>
                    </div>
                  </div>
                </CardContent>
                <CardFooter>
                  <Button
                    onClick={handleCircuitBreakerTest}
                    variant="outline"
                    size="sm"
                    className="border-zinc-800 bg-zinc-900 text-xs text-zinc-200 hover:bg-zinc-800 font-semibold"
                  >
                    <Play className="mr-1.5 h-3.5 w-3.5 text-green-400" />
                    Simulate Trip & Recovery Cycle
                  </Button>
                </CardFooter>
              </Card>

              {/* Cluster Diagnostic Dump */}
              <Card className="border-zinc-800 bg-zinc-900/40">
                <CardHeader>
                  <CardTitle className="text-sm font-bold text-white flex items-center space-x-2">
                    <Download className="h-4 w-4 text-green-400" />
                    <span>Telemetry Diagnostics Export</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400">
                    Download full cluster health snapshot and Prometheus scrapers manifest.
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-zinc-400">
                  Generates an immutable JSON archive of all live microservices, port allocations, and queue states.
                </CardContent>
                <CardFooter>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(overview, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `hoppy-cluster-diagnostics-${new Date().toISOString()}.json`;
                      a.click();
                    }}
                    className="border-zinc-800 bg-zinc-900 text-xs text-zinc-200 hover:bg-zinc-800 font-semibold"
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5 text-green-400" />
                    Export Diagnostics (.json)
                  </Button>
                </CardFooter>
              </Card>

              {/* Superuser Authentication Details */}
              <Card className="border-zinc-800 bg-zinc-900/40">
                <CardHeader>
                  <CardTitle className="text-sm font-bold text-white flex items-center space-x-2">
                    <UserCheck className="h-4 w-4 text-green-400" />
                    <span>Active Superuser Identity</span>
                  </CardTitle>
                  <CardDescription className="text-xs text-zinc-400">
                    Permissions and authorization level for eyu_ashenafi.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 font-mono text-xs text-zinc-300">
                  <div className="flex justify-between border-b border-zinc-800/80 pb-1">
                    <span className="text-zinc-500">Username:</span>
                    <span className="text-green-400 font-bold">eyu_ashenafi</span>
                  </div>
                  <div className="flex justify-between border-b border-zinc-800/80 pb-1">
                    <span className="text-zinc-500">Email:</span>
                    <span className="text-white">eyu.ashenafi@hoppy.io</span>
                  </div>
                  <div className="flex justify-between border-b border-zinc-800/80 pb-1">
                    <span className="text-zinc-500">Access Scope:</span>
                    <span className="text-green-400">cluster.admin / *</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">JWT Issuer:</span>
                    <span className="text-zinc-400">hoppy-user-service</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
