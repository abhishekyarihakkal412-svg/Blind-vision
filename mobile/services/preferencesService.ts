import {
  AccessibilitySettings,
  FontScaleOption,
  SpeechRateOption,
  SupportedLanguage,
  ThemeMode,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  isRemoteToken,
} from './apiClient';

interface BackendPreferencesPayload {
  theme_mode: ThemeMode;
  high_contrast: boolean;
  font_scale: FontScaleOption;
  voice_feedback_enabled: boolean;
  speech_rate: SpeechRateOption;
  haptic_feedback_enabled: boolean;
  reduce_motion: boolean;
  language: SupportedLanguage;
}

export interface RemotePreferencesResult {
  preferences: Partial<AccessibilitySettings> | null;
  unauthorized?: boolean;
}

export async function fetchRemotePreferences(
  accessToken?: string | null
): Promise<RemotePreferencesResult> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl || !isRemoteToken(accessToken)) {
    return { preferences: null };
  }

  const res = await fetch(`${baseUrl}/api/preferences`, {
    method: 'GET',
    headers: buildAuthHeaders(accessToken),
  });
  if (res.status === 401) {
    return { preferences: null, unauthorized: true };
  }
  if (!res.ok) {
    return { preferences: null };
  }

  const data = (await res.json()) as BackendPreferencesPayload;
  return {
    preferences: {
      themeMode: data.theme_mode,
      highContrast: data.high_contrast,
      fontScale: data.font_scale,
      voiceFeedbackEnabled: data.voice_feedback_enabled,
      speechRate: data.speech_rate,
      hapticFeedbackEnabled: data.haptic_feedback_enabled,
      reduceMotion: data.reduce_motion,
      language: data.language,
    },
  };
}

export async function syncRemotePreferences(
  settings: AccessibilitySettings,
  accessToken?: string | null
): Promise<void> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl || !isRemoteToken(accessToken)) return;

  const payload: BackendPreferencesPayload = {
    theme_mode: settings.themeMode,
    high_contrast: settings.highContrast,
    font_scale: settings.fontScale,
    voice_feedback_enabled: settings.voiceFeedbackEnabled,
    speech_rate: settings.speechRate,
    haptic_feedback_enabled: settings.hapticFeedbackEnabled,
    reduce_motion: settings.reduceMotion,
    language: settings.language,
  };

  await fetch(`${baseUrl}/api/preferences`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(accessToken),
    },
    body: JSON.stringify(payload),
  }).catch(() => {});
}
