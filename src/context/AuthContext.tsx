import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { apiFetch, setAccessToken } from '../lib/api.ts';
import {
  firebaseAuth,
  formatFirebaseAuthError,
  googleAuthProvider,
} from '../lib/firebase.ts';
import { useTheme, type ThemePreference } from './ThemeContext.tsx';
import type { UserRole } from '../domain/rules.ts';

export interface ProducerProfile {
  farmOrBrandName: string;
  department: string;
  municipality: string;
  bio: string;
  pickupNotes: string;
  payoutBankName: string | null;
  payoutAccountType: string | null;
  payoutAccountLast4: string | null;
  payoutHolderDocument: string | null;
}

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string;
  avatarUrl: string | null;
  themePreference: ThemePreference;
  twoFactorEnabled: boolean;
  producerProfile: ProducerProfile | null;
}

export interface TwoFactorChallenge {
  challengeId: string;
  expiresAt: string;
  maskedEmail: string;
  maxAttempts: number;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  role: UserRole;
  farmOrBrandName?: string;
  department?: string;
  municipality?: string;
}

export interface PendingGoogleOnboarding {
  idToken: string;
  email: string;
  fullName: string;
}

interface AuthContextValue {
  user: SessionUser | null;
  isLoading: boolean;
  cartCount: number;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  pendingGoogleOnboarding: PendingGoogleOnboarding | null;
  clearPendingGoogleOnboarding: () => void;
  login: (
    email: string,
    password: string,
  ) => Promise<{ requiresTwoFactor: true; challenge: TwoFactorChallenge } | { requiresTwoFactor: false; user: SessionUser }>;
  verifyLoginOtp: (challengeId: string, code: string) => Promise<SessionUser>;
  register: (input: RegisterInput) => Promise<SessionUser>;
  signInWithGoogle: (extra?: {
    role?: UserRole;
    phone?: string;
    farmOrBrandName?: string;
    department?: string;
    municipality?: string;
    cachedIdToken?: string;
  }) => Promise<
    | { needsRoleSelection: true; email: string; fullName: string; idToken: string }
    | { needsRoleSelection: false; user: SessionUser }
    | { redirecting: true }
    | { cancelled: true }
  >;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshCartCount: () => Promise<void>;
  updateLocalUser: (next: SessionUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

type RefreshBootstrapPayload = {
  authenticated?: boolean;
  accessToken: string | null;
  user: SessionUser | null;
};

let bootstrapRefreshPromise: Promise<RefreshBootstrapPayload | null> | null = null;

function runBootstrapRefresh(): Promise<RefreshBootstrapPayload | null> {
  if (!bootstrapRefreshPromise) {
    bootstrapRefreshPromise = apiFetch<RefreshBootstrapPayload>('/api/auth/refresh', {
      method: 'POST',
      skipAuthRefresh: true,
    })
      .catch(() => null)
      .finally(() => {
        // Clear after microtask window so subsequent explicit mounts/reloads can refresh cleanly
        window.setTimeout(() => {
          bootstrapRefreshPromise = null;
        }, 250);
      });
  }
  return bootstrapRefreshPromise;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [cartCount, setCartCount] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingGoogleOnboarding, setPendingGoogleOnboarding] =
    useState<PendingGoogleOnboarding | null>(null);
  const { setThemePreference } = useTheme();

  const clearPendingGoogleOnboarding = useCallback(() => {
    setPendingGoogleOnboarding(null);
  }, []);

  const applyAuthenticatedUser = useCallback(
    (nextUser: SessionUser, token: string) => {
      setAccessToken(token);
      setUser(nextUser);
      if (nextUser.themePreference) {
        setThemePreference(nextUser.themePreference);
      }
    },
    [setThemePreference],
  );

  const refreshCartCount = useCallback(async () => {
    try {
      const data = await apiFetch<{ items: Array<{ quantity: number }> }>('/api/buyer/cart');
      const totalQty = data.items.reduce((acc, item) => acc + item.quantity, 0);
      setCartCount(totalQty);
    } catch {
      setCartCount(0);
    }
  }, []);

  // Bootstrap session via HttpOnly refresh cookie (deduplicated across React StrictMode mounts)
  useEffect(() => {
    let active = true;
    (async () => {
      const res = await runBootstrapRefresh();
      if (!active) return;
      if (res && res.accessToken && res.user) {
        applyAuthenticatedUser(res.user, res.accessToken);
      } else {
        setAccessToken(null);
        setUser(null);
      }
      setIsLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [applyAuthenticatedUser]);

  // Complete Google Sign-In when returning from signInWithRedirect fallback
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await getRedirectResult(firebaseAuth);
        if (!active || !result?.user) return;
        const idToken = await result.user.getIdToken();
        const res = await apiFetch<
          | { needsRoleSelection: true; email: string; fullName: string }
          | { needsRoleSelection?: false; accessToken: string; user: SessionUser }
        >('/api/auth/firebase', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
          skipAuthRefresh: true,
        });
        if (!active) return;
        if ('needsRoleSelection' in res && res.needsRoleSelection) {
          setPendingGoogleOnboarding({
            idToken,
            email: res.email,
            fullName: res.fullName,
          });
        } else {
          setPendingGoogleOnboarding(null);
          applyAuthenticatedUser(res.user, res.accessToken);
        }
      } catch {
        // Ignore redirect check errors when no redirect flow occurred
      }
    })();
    return () => {
      active = false;
    };
  }, [applyAuthenticatedUser]);

  useEffect(() => {
    if (user?.role === 'BUYER') {
      void refreshCartCount();
    } else {
      setCartCount(0);
    }
  }, [user?.id, user?.role, refreshCartCount]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch<
        | ({ requiresTwoFactor: true } & TwoFactorChallenge)
        | { requiresTwoFactor?: false; accessToken: string; user: SessionUser }
      >('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        skipAuthRefresh: true,
      });

      if ('requiresTwoFactor' in res && res.requiresTwoFactor) {
        return {
          requiresTwoFactor: true as const,
          challenge: {
            challengeId: res.challengeId,
            expiresAt: res.expiresAt,
            maskedEmail: res.maskedEmail,
            maxAttempts: res.maxAttempts,
          },
        };
      }

      applyAuthenticatedUser(res.user, res.accessToken);
      return { requiresTwoFactor: false as const, user: res.user };
    },
    [applyAuthenticatedUser],
  );

  const verifyLoginOtp = useCallback(
    async (challengeId: string, code: string) => {
      const res = await apiFetch<{ accessToken: string; user: SessionUser }>(
        '/api/auth/2fa/verify-login',
        {
          method: 'POST',
          body: JSON.stringify({ challengeId, code }),
          skipAuthRefresh: true,
        },
      );
      applyAuthenticatedUser(res.user, res.accessToken);
      return res.user;
    },
    [applyAuthenticatedUser],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const res = await apiFetch<{ accessToken: string; user: SessionUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
        skipAuthRefresh: true,
      });
      applyAuthenticatedUser(res.user, res.accessToken);
      return res.user;
    },
    [applyAuthenticatedUser],
  );

  const signInWithGoogle = useCallback(
    async (extra?: {
      role?: UserRole;
      phone?: string;
      farmOrBrandName?: string;
      department?: string;
      municipality?: string;
      cachedIdToken?: string;
    }) => {
      let idToken = extra?.cachedIdToken;
      if (!idToken) {
        try {
          const credential = await signInWithPopup(firebaseAuth, googleAuthProvider);
          idToken = await credential.user.getIdToken();
        } catch (err) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code || '')
              : '';
          if (
            code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment'
          ) {
            await signInWithRedirect(firebaseAuth, googleAuthProvider);
            return { redirecting: true as const };
          }
          if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
            return { cancelled: true as const };
          }
          throw new Error(formatFirebaseAuthError(err));
        }
      }
      const res = await apiFetch<
        | { needsRoleSelection: true; email: string; fullName: string }
        | { needsRoleSelection?: false; accessToken: string; user: SessionUser }
      >('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({
          idToken,
          role: extra?.role,
          phone: extra?.phone,
          farmOrBrandName: extra?.farmOrBrandName,
          department: extra?.department,
          municipality: extra?.municipality,
        }),
        skipAuthRefresh: true,
      });

      if ('needsRoleSelection' in res && res.needsRoleSelection) {
        const pending = {
          idToken,
          email: res.email,
          fullName: res.fullName,
        };
        setPendingGoogleOnboarding(pending);
        return {
          needsRoleSelection: true as const,
          ...pending,
        };
      }

      setPendingGoogleOnboarding(null);
      applyAuthenticatedUser(res.user, res.accessToken);
      return { needsRoleSelection: false as const, user: res.user };
    },
    [applyAuthenticatedUser],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRefresh: true });
    } catch {
      // Clear local session regardless
    }
    setAccessToken(null);
    setUser(null);
    setCartCount(0);
    setSettingsOpen(false);
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await apiFetch<{ user: SessionUser }>('/api/account/me');
    setUser(res.user);
    if (res.user.themePreference) {
      setThemePreference(res.user.themePreference);
    }
  }, [setThemePreference]);

  const updateLocalUser = useCallback(
    (next: SessionUser) => {
      setUser(next);
      if (next.themePreference) {
        setThemePreference(next.themePreference);
      }
    },
    [setThemePreference],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        cartCount,
        settingsOpen,
        setSettingsOpen,
        pendingGoogleOnboarding,
        clearPendingGoogleOnboarding,
        login,
        verifyLoginOtp,
        register,
        signInWithGoogle,
        logout,
        refreshUser,
        refreshCartCount,
        updateLocalUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
