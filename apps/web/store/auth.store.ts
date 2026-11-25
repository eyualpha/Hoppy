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
  createdAt: string;
}

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setAuth: (user: UserProfile, accessToken: string, refreshToken?: string) => void;
  updateUser: (partial: Partial<UserProfile>) => void;
  logout: () => void;
  initSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: true,
  setAuth: (user, accessToken, refreshToken) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('hoppy_access_token', accessToken);
      if (refreshToken) localStorage.setItem('hoppy_refresh_token', refreshToken);
      localStorage.setItem('hoppy_user', JSON.stringify(user));
    }
    set({
      user,
      accessToken,
      refreshToken: refreshToken || null,
      isAuthenticated: true,
      isLoading: false,
    });
  },
  updateUser: (partial) => {
    set((state) => {
      if (!state.user) return state;
      const updated = { ...state.user, ...partial };
      if (typeof window !== 'undefined') {
        localStorage.setItem('hoppy_user', JSON.stringify(updated));
      }
      return { user: updated };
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
        set({
          user,
          accessToken: token,
          refreshToken,
          isAuthenticated: true,
          isLoading: false,
        });
      } else {
        set({ isLoading: false });
      }
    } catch {
      set({ isLoading: false });
    }
  },
}));
