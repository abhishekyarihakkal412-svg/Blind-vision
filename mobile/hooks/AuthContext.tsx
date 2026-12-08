import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  loadOnboardingCompleted,
  loginUser,
  logoutUser,
  registerUser,
  restoreSession,
  saveOnboardingCompleted,
  startGuestSession,
} from '@/services';
import {
  AuthSession,
  LoginCredentials,
  RegisterPayload,
  SupportedLanguage,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';

interface AuthContextValue {
  session: AuthSession | null;
  hasCompletedOnboarding: boolean;
  isHydrated: boolean;
  login: (credentials: LoginCredentials) => Promise<AuthSession>;
  register: (payload: RegisterPayload) => Promise<AuthSession>;
  continueAsGuest: (language?: SupportedLanguage) => Promise<AuthSession>;
  logout: () => Promise<void>;
  completeOnboarding: () => Promise<void>;
  resetOnboarding: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { settings, updateSettings, syncFromRemote } = useAccessibility();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function hydrate() {
      const [onboarded, storedSession] = await Promise.all([
        loadOnboardingCompleted(),
        restoreSession(),
      ]);
      if (!mounted) return;
      setHasCompletedOnboarding(onboarded);
      setSession(storedSession);
      if (storedSession?.accessToken) {
        syncFromRemote(storedSession.accessToken)
          .then((valid) => {
            if (!valid && mounted) {
              logoutUser().catch(() => {});
              setSession(null);
            }
          })
          .catch(() => {});
      }
      setIsHydrated(true);
    }

    hydrate();
    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(
    async (credentials: LoginCredentials) => {
      const nextSession = await loginUser(credentials);
      setSession(nextSession);
      await syncFromRemote(nextSession.accessToken).catch(() => {});
      if (nextSession.user.preferredLanguage !== settings.language) {
        await updateSettings({ language: nextSession.user.preferredLanguage });
      }
      return nextSession;
    },
    [settings.language, syncFromRemote, updateSettings]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const nextSession = await registerUser(payload);
      setSession(nextSession);
      await updateSettings({ language: payload.preferredLanguage });
      return nextSession;
    },
    [updateSettings]
  );

  const continueAsGuest = useCallback(
    async (language?: SupportedLanguage) => {
      const targetLanguage = language ?? settings.language;
      const nextSession = await startGuestSession(targetLanguage);
      setSession(nextSession);
      return nextSession;
    },
    [settings.language]
  );

  const logout = useCallback(async () => {
    await logoutUser();
    setSession(null);
  }, []);

  const completeOnboarding = useCallback(async () => {
    await saveOnboardingCompleted(true);
    setHasCompletedOnboarding(true);
  }, []);

  const resetOnboarding = useCallback(async () => {
    await saveOnboardingCompleted(false);
    setHasCompletedOnboarding(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      hasCompletedOnboarding,
      isHydrated,
      login,
      register,
      continueAsGuest,
      logout,
      completeOnboarding,
      resetOnboarding,
    }),
    [
      session,
      hasCompletedOnboarding,
      isHydrated,
      login,
      register,
      continueAsGuest,
      logout,
      completeOnboarding,
      resetOnboarding,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

