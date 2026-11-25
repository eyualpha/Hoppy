import { create } from 'zustand';

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  interests?: string[];
  role?: 'superuser' | 'admin' | 'user';
  createdAt: string;
}

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isSuperuser: boolean;
  isLoading: boolean;
  setAuth: (user: UserProfile, accessToken: string, refreshToken?: string) => void;
  updateUser: (partial: Partial<UserProfile>) => void;
  logout: () => void;
  initSession: () => void;
  loginAsSuperuser: () => Promise<boolean>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isSuperuser: false,
  isLoading: true,
  setAuth: (user, accessToken, refreshToken) => {
    const isSuper = user.username === 'eyu_ashenafi' || user.role === 'superuser' || user.role === 'admin';
    const enrichedUser: UserProfile = {
      ...user,
      role: isSuper ? 'superuser' : user.role || 'user',
    };
    if (typeof window !== 'undefined') {
      localStorage.setItem('hoppy_access_token', accessToken);
      if (refreshToken) localStorage.setItem('hoppy_refresh_token', refreshToken);
      localStorage.setItem('hoppy_user', JSON.stringify(enrichedUser));
    }
    set({
      user: enrichedUser,
      accessToken,
      refreshToken: refreshToken || null,
      isAuthenticated: true,
      isSuperuser: isSuper,
      isLoading: false,
    });
  },
  updateUser: (partial) => {
    set((state) => {
      if (!state.user) return state;
      const updated = { ...state.user, ...partial };
      const isSuper = updated.username === 'eyu_ashenafi' || updated.role === 'superuser' || updated.role === 'admin';
      if (typeof window !== 'undefined') {
        localStorage.setItem('hoppy_user', JSON.stringify(updated));
      }
      return { user: updated, isSuperuser: isSuper };
    });
  },
  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('hoppy_access_token');
      localStorage.removeItem('hoppy_refresh_token');
      localStorage.removeItem('hoppy_user');
    }
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isSuperuser: false,
      isLoading: false,
    });
  },
  initSession: () => {
    if (typeof window === 'undefined') {
      set({ isLoading: false });
      return;
    }
    try {
      const token = localStorage.getItem('hoppy_access_token');
      const refreshToken = localStorage.getItem('hoppy_refresh_token');
      const userJson = localStorage.getItem('hoppy_user');
      if (token && userJson) {
        const user = JSON.parse(userJson);
        const isSuper = user.username === 'eyu_ashenafi' || user.role === 'superuser' || user.role === 'admin';
        set({
          user: { ...user, role: isSuper ? 'superuser' : user.role || 'user' },
          accessToken: token,
          refreshToken,
          isAuthenticated: true,
          isSuperuser: isSuper,
          isLoading: false,
        });
      } else {
        set({ isLoading: false });
      }
    } catch {
      set({ isLoading: false });
    }
  },
  loginAsSuperuser: async () => {
    try {
      const res = await fetch('http://localhost:3000/api/users/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'eyu.ashenafi@hoppy.io',
          password: 'Password123!',
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const { user, accessToken, refreshToken } = data.data;
        const enrichedUser: UserProfile = {
          ...user,
          role: 'superuser',
        };
        if (typeof window !== 'undefined') {
          localStorage.setItem('hoppy_access_token', accessToken);
          if (refreshToken) localStorage.setItem('hoppy_refresh_token', refreshToken);
          localStorage.setItem('hoppy_user', JSON.stringify(enrichedUser));
        }
        set({
          user: enrichedUser,
          accessToken,
          refreshToken,
          isAuthenticated: true,
          isSuperuser: true,
          isLoading: false,
        });
        return true;
      }
      return false;
    } catch (e) {
      console.error('Superuser login failed:', e);
      return false;
    }
  },
}));
