import { SupportedLanguage } from './accessibility';

/**
 * Authenticated user model (Phase 1 local session; synced with FastAPI in Phase 6).
 */
export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  preferredLanguage: SupportedLanguage;
  isGuest?: boolean;
  createdAt: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  preferredLanguage: SupportedLanguage;
}

export interface AuthSession {
  user: UserProfile;
  /** Placeholder token in Phase 1; JWT issued by FastAPI in Phase 6. */
  accessToken: string;
}

