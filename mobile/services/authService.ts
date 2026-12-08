import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AuthSession,
  LoginCredentials,
  RegisterPayload,
  SupportedLanguage,
  UserProfile,
} from '@/types';
import { getApiBaseUrl, parseErrorResponse } from './apiClient';
import {
  STORAGE_KEYS,
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
} from './storage';

interface LocalUserRecord {
  profile: UserProfile;
  passwordPreviewHash: string;
}

interface BackendAuthResponse {
  access_token: string;
  user: {
    id: string;
    full_name: string;
    email: string;
    preferred_language: SupportedLanguage;
    created_at: string;
  };
}

function simpleLocalDigest(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return `local_${Math.abs(hash).toString(16)}`;
}

async function getLocalUsers(): Promise<LocalUserRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.REGISTERED_USERS);
    if (!raw) return [];
    return JSON.parse(raw) as LocalUserRecord[];
  } catch {
    return [];
  }
}

async function saveLocalUsers(users: LocalUserRecord[]): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.REGISTERED_USERS,
    JSON.stringify(users)
  );
}

/**
 * Registers a user via FastAPI POST /api/auth/register when EXPO_PUBLIC_API_URL
 * is configured, or falls back to local device storage when offline.
 */
export async function registerUser(
  payload: RegisterPayload
): Promise<AuthSession> {
  const emailNormalized = payload.email.trim().toLowerCase();
  const fullNameNormalized = payload.fullName.trim();

  if (fullNameNormalized.length < 2) {
    throw new Error('Please enter your full name (at least 2 characters).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized)) {
    throw new Error('Please enter a valid email address.');
  }
  if (payload.password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  const apiBaseUrl = getApiBaseUrl();
  if (apiBaseUrl) {
    const res = await fetch(`${apiBaseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: fullNameNormalized,
        email: emailNormalized,
        password: payload.password,
        preferred_language: payload.preferredLanguage,
      }),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Unable to register account.');
      throw new Error(msg);
    }

    const data = (await res.json()) as BackendAuthResponse;
    const session: AuthSession = {
      accessToken: data.access_token,
      user: {
        id: data.user.id,
        fullName: data.user.full_name,
        email: data.user.email,
        preferredLanguage: data.user.preferred_language,
        isGuest: false,
        createdAt: data.user.created_at,
      },
    };
    await saveAuthSession(session);
    return session;
  }

  const users = await getLocalUsers();
  const exists = users.some(
    (entry) => entry.profile.email.toLowerCase() === emailNormalized
  );
  if (exists) {
    throw new Error(
      'An account with this email already exists on this device. Please sign in instead.'
    );
  }

  const profile: UserProfile = {
    id: `user_${Date.now()}`,
    fullName: fullNameNormalized,
    email: emailNormalized,
    preferredLanguage: payload.preferredLanguage,
    isGuest: false,
    createdAt: new Date().toISOString(),
  };

  await saveLocalUsers([
    ...users,
    { profile, passwordPreviewHash: simpleLocalDigest(payload.password) },
  ]);

  const session: AuthSession = {
    user: profile,
    accessToken: `local_session_${Date.now()}`,
  };
  await saveAuthSession(session);
  return session;
}

/**
 * Authenticates via FastAPI POST /api/auth/login when EXPO_PUBLIC_API_URL
 * is configured, or falls back to local device storage when offline.
 */
export async function loginUser(
  credentials: LoginCredentials
): Promise<AuthSession> {
  const emailNormalized = credentials.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized)) {
    throw new Error('Please enter a valid email address.');
  }
  if (!credentials.password) {
    throw new Error('Please enter your password.');
  }

  const apiBaseUrl = getApiBaseUrl();
  if (apiBaseUrl) {
    const res = await fetch(`${apiBaseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailNormalized,
        password: credentials.password,
      }),
    });

    if (!res.ok) {
      const msg = await parseErrorResponse(res, 'Invalid email or password.');
      throw new Error(msg);
    }

    const data = (await res.json()) as BackendAuthResponse;
    const session: AuthSession = {
      accessToken: data.access_token,
      user: {
        id: data.user.id,
        fullName: data.user.full_name,
        email: data.user.email,
        preferredLanguage: data.user.preferred_language,
        isGuest: false,
        createdAt: data.user.created_at,
      },
    };
    await saveAuthSession(session);
    return session;
  }

  const users = await getLocalUsers();
  const match = users.find(
    (entry) => entry.profile.email.toLowerCase() === emailNormalized
  );

  if (!match) {
    throw new Error(
      'No local account found for this email. Create an account or use Guest Demo mode.'
    );
  }

  if (match.passwordPreviewHash !== simpleLocalDigest(credentials.password)) {
    throw new Error('Incorrect password. Please try again.');
  }

  const session: AuthSession = {
    user: match.profile,
    accessToken: `local_session_${Date.now()}`,
  };
  await saveAuthSession(session);
  return session;
}

export async function startGuestSession(
  language: SupportedLanguage
): Promise<AuthSession> {
  const session: AuthSession = {
    user: {
      id: 'guest_local',
      fullName: 'Guest User',
      email: 'guest@visionmate.local',
      preferredLanguage: language,
      isGuest: true,
      createdAt: new Date().toISOString(),
    },
    accessToken: 'local_guest_session',
  };
  await saveAuthSession(session);
  return session;
}

export async function restoreSession(): Promise<AuthSession | null> {
  return loadAuthSession();
}

export async function logoutUser(): Promise<void> {
  await clearAuthSession();
}
