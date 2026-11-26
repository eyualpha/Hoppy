import { apiClient } from './client';
import type { UserProfile } from '@/store/auth.store';

// ── Domain Types ──────────────────────────────────────────────────────────────

export interface Category {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  parentCategory: string | null;
}

export interface Hobby {
  _id: string;
  name: string;
  slug: string;
  description: string;
  category: Category | string;
  tags: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  imageUrl?: string;
  popularity: number;
  createdAt?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  hobbyId: string;
  organizerId: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  startDate: string;
  endDate?: string | null;
  maxAttendees: number;
  currentAttendees: number;
  status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'COMPLETED';
  averageRating: number;
  imageUrl?: string | null;
  distanceKm?: number;
  createdAt: string;
  updatedAt: string;
}

export type RsvpStatus = 'GOING' | 'MAYBE' | 'NOT_GOING';

export interface RsvpRecord {
  id: string;
  eventId: string;
  userId: string;
  status: RsvpStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface HobbyRecommendation {
  hobbyId: string;
  name: string;
  score: number;
  description?: string;
  tags: string[];
}

export interface RecommendationResult {
  userId: string;
  recommendations: HobbyRecommendation[];
  cached: boolean;
  fallback?: boolean;
}

export interface MatchedEventSuggestion {
  event: EventItem;
  matchScore: number; // 0-100 percentage
  matchedHobbyName?: string;
  matchedTags: string[];
}

export type ReviewTargetType = 'EVENT' | 'HOBBY';

export interface ReviewItem {
  _id: string;
  userId: string;
  targetId: string;
  targetType: ReviewTargetType;
  rating: number;
  title?: string;
  comment: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewStats {
  targetId: string;
  targetType: ReviewTargetType | null;
  mean: number;
  totalCount: number;
  distribution: {
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
  };
}

export type NotificationType =
  | 'EVENT_REMINDER'
  | 'EVENT_CANCELLED'
  | 'NEW_RECOMMENDATION'
  | 'WELCOME';

export interface NotificationItem {
  _id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

// ── Auth & Profile API ────────────────────────────────────────────────────────

export const authApi = {
  async register(payload: {
    email: string;
    username: string;
    password: string;
    firstName?: string;
    lastName?: string;
    bio?: string;
    interests?: string[];
  }) {
    const res = await apiClient.post('/api/users/register', payload);
    return res.data.data as {
      user: UserProfile;
      accessToken: string;
      refreshToken: string;
    };
  },

  async login(payload: { email: string; password: string }) {
    const res = await apiClient.post('/api/users/login', payload);
    return res.data.data as {
      user: UserProfile;
      accessToken: string;
      refreshToken: string;
    };
  },

  async getProfile() {
    const res = await apiClient.get('/api/users/profile');
    return (res.data.data?.user ?? res.data.data) as UserProfile;
  },

  async updateProfile(payload: {
    username?: string;
    firstName?: string | null;
    lastName?: string | null;
    bio?: string | null;
    avatarUrl?: string | null;
    interests?: string[];
  }) {
    const res = await apiClient.patch('/api/users/profile', payload);
    return (res.data.data?.user ?? res.data.data) as UserProfile;
  },
};

// ── Hobbies & Categories API ──────────────────────────────────────────────────

export const hobbiesApi = {
  async list(params?: {
    search?: string;
    category?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    tag?: string;
    page?: number;
    limit?: number;
  }) {
    const cleanParams: Record<string, string | number> = {};
    if (params?.search?.trim()) cleanParams.search = params.search.trim();
    if (params?.category?.trim()) cleanParams.category = params.category.trim();
    if (params?.difficulty) cleanParams.difficulty = params.difficulty;
    if (params?.tag?.trim()) cleanParams.tag = params.tag.trim();
    if (params?.page) cleanParams.page = params.page;
    if (params?.limit) cleanParams.limit = params.limit;

    const res = await apiClient.get('/api/hobbies', { params: cleanParams });
    return {
      items: (res.data.data || []) as Hobby[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getById(id: string) {
    const res = await apiClient.get(`/api/hobbies/${encodeURIComponent(id)}`);
    return res.data.data as Hobby;
  },

  async listCategories() {
    const res = await apiClient.get('/api/categories');
    return (res.data.data || []) as Category[];
  },
};

// ── Events & RSVPs API ────────────────────────────────────────────────────────

export const eventsApi = {
  async list(params?: { hobbyId?: string; city?: string; status?: string }) {
    const res = await apiClient.get('/api/events', { params });
    const data = res.data.data;
    return (Array.isArray(data) ? data : data?.events || []) as EventItem[];
  },

  async nearby(params: { latitude: number; longitude: number; radiusKm?: number }) {
    const res = await apiClient.get('/api/events/nearby', { params });
    const data = res.data.data;
    return (Array.isArray(data) ? data : data?.events || []) as EventItem[];
  },

  async getById(id: string) {
    const res = await apiClient.get(`/api/events/${encodeURIComponent(id)}`);
    return (res.data.data?.event ?? res.data.data) as EventItem;
  },

  async create(payload: {
    title: string;
    description: string;
    hobbyId: string;
    city: string;
    address: string;
    latitude: number;
    longitude: number;
    startDate: string;
    endDate?: string;
    maxAttendees: number;
  }) {
    const res = await apiClient.post('/api/events', payload);
    return (res.data.data?.event ?? res.data.data) as EventItem;
  },

  async update(
    id: string,
    payload: Partial<{
      title: string;
      description: string;
      city: string;
      address: string;
      maxAttendees: number;
      status: 'DRAFT' | 'PUBLISHED' | 'COMPLETED';
    }>,
  ) {
    const res = await apiClient.patch(`/api/events/${encodeURIComponent(id)}`, payload);
    return (res.data.data?.event ?? res.data.data) as EventItem;
  },

  async cancel(id: string, reason?: string) {
    const res = await apiClient.post(`/api/events/${encodeURIComponent(id)}/cancel`, {
      ...(reason ? { reason } : {}),
    });
    return (res.data.data?.event ?? res.data.data) as EventItem;
  },

  async listRsvps(id: string, status?: RsvpStatus) {
    const res = await apiClient.get(`/api/events/${encodeURIComponent(id)}/rsvps`, {
      params: status ? { status } : undefined,
    });
    return (res.data.data?.rsvps || []) as RsvpRecord[];
  },

  async getMyRsvp(id: string) {
    const res = await apiClient.get(`/api/events/${encodeURIComponent(id)}/rsvps/me`);
    return res.data.data as { rsvp: RsvpRecord | null; hasRsvp: boolean };
  },

  async submitRsvp(id: string, status: RsvpStatus) {
    const res = await apiClient.post(`/api/events/${encodeURIComponent(id)}/rsvp`, { status });
    return res.data.data as {
      rsvp: RsvpRecord;
      event: EventItem;
      statusTransition: { from: string | null; to: string };
    };
  },

  async deleteRsvp(id: string) {
    const res = await apiClient.delete(`/api/events/${encodeURIComponent(id)}/rsvp`);
    return res.data.data as { event: EventItem; removedStatus: string };
  },
};

// ── Matching & Recommendations API ────────────────────────────────────────────

export const matchingApi = {
  async getRecommendations(userId: string) {
    const res = await apiClient.get(`/api/recommendations/${encodeURIComponent(userId)}`);
    return res.data as RecommendationResult;
  },

  async updateInterests(userId: string, interests: string[]) {
    const res = await apiClient.put(
      `/api/recommendations/${encodeURIComponent(userId)}/interests`,
      { interests },
    );
    return res.data as { userId: string; interests: string[]; cacheEvicted: boolean };
  },

  async refreshRecommendations(userId: string) {
    await apiClient.post(`/api/recommendations/${encodeURIComponent(userId)}/refresh`);
    return this.getRecommendations(userId);
  },
};

/**
 * Computes matched event suggestions by cross-referencing published events against
 * the user's TF-IDF hobby recommendations and interest tags.
 */
export function computeMatchedEventSuggestions(
  events: EventItem[],
  recommendations: HobbyRecommendation[],
  userInterests: string[] = [],
): MatchedEventSuggestion[] {
  const normalizedInterests = userInterests.map((i) => i.toLowerCase().trim()).filter(Boolean);
  const recById = new Map(recommendations.map((r) => [r.hobbyId, r]));

  const suggestions: MatchedEventSuggestion[] = [];

  for (const event of events) {
    if (event.status !== 'PUBLISHED') continue;

    const matchedTags = new Set<string>();
    let bestScore = 0;
    let matchedHobbyName: string | undefined;

    // 1. Direct hobbyId match from TF-IDF recommendation engine
    const directRec = recById.get(event.hobbyId);
    if (directRec) {
      bestScore = Math.max(bestScore, directRec.score > 0 ? Math.round(directRec.score * 100) : 78);
      matchedHobbyName = directRec.name;
      directRec.tags.forEach((t) => matchedTags.add(t));
    }

    // 2. Semantic keyword / tag overlap across event title & description
    const eventText = `${event.title} ${event.description}`.toLowerCase();

    for (const rec of recommendations) {
      const recKeywords = [rec.name.toLowerCase(), ...rec.tags.map((t) => t.toLowerCase())];
      const hits = recKeywords.filter((kw) => kw.length >= 3 && eventText.includes(kw));
      if (hits.length > 0) {
        const recScore = Math.round(Math.max(rec.score * 100, 65 + Math.min(hits.length * 8, 25)));
        if (recScore > bestScore) {
          bestScore = recScore;
          matchedHobbyName = rec.name;
        }
        hits.forEach((h) => matchedTags.add(h));
      }
    }

    for (const interest of normalizedInterests) {
      const tokens = interest.split(/\s+/).filter((t) => t.length >= 3);
      if (tokens.some((tok) => eventText.includes(tok))) {
        bestScore = Math.max(bestScore, 72);
        matchedTags.add(interest);
      }
    }

    if (bestScore > 0) {
      suggestions.push({
        event,
        matchScore: Math.min(99, bestScore),
        matchedHobbyName,
        matchedTags: Array.from(matchedTags).slice(0, 4),
      });
    }
  }

  return suggestions.sort((a, b) => b.matchScore - a.matchScore);
}

// ── Reviews & Ratings API ─────────────────────────────────────────────────────

export const reviewsApi = {
  async list(params: {
    targetId?: string;
    targetType?: ReviewTargetType;
    userId?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await apiClient.get('/api/reviews', { params });
    return {
      items: (res.data.data || []) as ReviewItem[],
      pagination: res.data.pagination as PaginationMeta,
    };
  },

  async getStats(targetId: string, targetType?: ReviewTargetType) {
    const res = await apiClient.get(`/api/reviews/${encodeURIComponent(targetId)}/stats`, {
      params: targetType ? { targetType } : undefined,
    });
    return res.data.data as ReviewStats;
  },

  async create(payload: {
    targetId: string;
    targetType: ReviewTargetType;
    rating: number;
    title?: string;
    comment: string;
  }) {
    const res = await apiClient.post('/api/reviews', payload);
    return {
      review: res.data.data as ReviewItem,
      stats: res.data.stats as ReviewStats,
    };
  },
};

// ── Notifications API ─────────────────────────────────────────────────────────

export const notificationsApi = {
  async list(params?: { page?: number; limit?: number; isRead?: boolean }) {
    const res = await apiClient.get('/api/notifications', { params });
    return res.data.data as {
      notifications: NotificationItem[];
      unreadCount: number;
      pagination: { page: number; limit: number; total: number; pages: number };
    };
  },

  async markRead(id: string) {
    const res = await apiClient.patch(`/api/notifications/${encodeURIComponent(id)}/read`);
    return res.data.data.notification as NotificationItem;
  },

  async markAllRead() {
    const res = await apiClient.patch('/api/notifications/read-all');
    return res.data.data as { modifiedCount: number };
  },
};

// ── Formatting & Error Helpers ────────────────────────────────────────────────

export function extractErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  const axiosErr = err as {
    response?: {
      data?: {
        message?: string;
        errors?: Record<string, string[]>;
      };
    };
    message?: string;
  };
  const fieldErrors = axiosErr?.response?.data?.errors;
  if (fieldErrors) {
    const firstKey = Object.keys(fieldErrors)[0];
    if (firstKey && fieldErrors[firstKey]?.[0]) {
      return `${firstKey}: ${fieldErrors[firstKey][0]}`;
    }
  }
  return axiosErr?.response?.data?.message || axiosErr?.message || fallback;
}
