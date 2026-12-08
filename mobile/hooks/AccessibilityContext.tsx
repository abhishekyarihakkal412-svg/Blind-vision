import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  DARK_PALETTE,
  DEFAULT_ACCESSIBILITY_SETTINGS,
  HIGH_CONTRAST_DARK_PALETTE,
  HIGH_CONTRAST_LIGHT_PALETTE,
  LIGHT_PALETTE,
} from '@/constants';
import {
  fetchRemotePreferences,
  loadAccessibilitySettings,
  loadAuthSession,
  saveAccessibilitySettings,
  speakText,
  stopSpeech,
  syncRemotePreferences,
} from '@/services';
import { AccessibilitySettings, ThemePalette } from '@/types';

interface AnnounceOptions {
  speak?: boolean;
  interrupt?: boolean;
}

interface AccessibilityContextValue {
  settings: AccessibilitySettings;
  palette: ThemePalette;
  isLoaded: boolean;
  updateSettings: (patch: Partial<AccessibilitySettings>) => Promise<void>;
  syncFromRemote: (accessToken?: string | null) => Promise<boolean>;
  resetSettings: () => Promise<void>;
  scaleFont: (baseSize: number) => number;
  announce: (message: string, options?: AnnounceOptions) => void;
  stopSpeaking: () => void;
  triggerHaptic: (kind?: 'light' | 'medium' | 'success' | 'error') => void;
}

const AccessibilityContext = createContext<AccessibilityContextValue | null>(
  null
);

function resolvePalette(
  settings: AccessibilitySettings,
  systemScheme: 'light' | 'dark' | null | undefined
): ThemePalette {
  const effectiveMode =
    settings.themeMode === 'system'
      ? systemScheme === 'light'
        ? 'light'
        : 'dark'
      : settings.themeMode;

  if (settings.highContrast) {
    return effectiveMode === 'light'
      ? HIGH_CONTRAST_LIGHT_PALETTE
      : HIGH_CONTRAST_DARK_PALETTE;
  }

  return effectiveMode === 'light' ? LIGHT_PALETTE : DARK_PALETTE;
}

export function AccessibilityProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();
  const [settings, setSettings] = useState<AccessibilitySettings>(
    DEFAULT_ACCESSIBILITY_SETTINGS
  );
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function hydrate() {
      const saved = await loadAccessibilitySettings();
      let systemReduceMotion =
        await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (
        Platform.OS === 'web' &&
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function'
      ) {
        systemReduceMotion =
          systemReduceMotion ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }

      if (!mounted) return;
      setSettings((prev) => ({
        ...prev,
        ...saved,
        reduceMotion: saved?.reduceMotion ?? systemReduceMotion,
      }));
      setIsLoaded(true);
    }

    hydrate();
    return () => {
      mounted = false;
    };
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AccessibilitySettings>) => {
      let nextSnapshot: AccessibilitySettings | null = null;
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        nextSnapshot = next;
        saveAccessibilitySettings(next).catch(() => {});
        return next;
      });
      const session = await loadAuthSession();
      if (session?.accessToken && nextSnapshot) {
        syncRemotePreferences(nextSnapshot, session.accessToken).catch(
          () => {}
        );
      }
    },
    []
  );

  const syncFromRemote = useCallback(
    async (accessToken?: string | null): Promise<boolean> => {
      const { preferences, unauthorized } =
        await fetchRemotePreferences(accessToken);
      if (unauthorized) return false;
      if (!preferences) return true;
      setSettings((prev) => {
        const merged = { ...prev, ...preferences };
        saveAccessibilitySettings(merged).catch(() => {});
        return merged;
      });
      return true;
    },
    []
  );

  const resetSettings = useCallback(async () => {
    setSettings(DEFAULT_ACCESSIBILITY_SETTINGS);
    await saveAccessibilitySettings(DEFAULT_ACCESSIBILITY_SETTINGS).catch(
      () => {}
    );
  }, []);

  const palette = useMemo(
    () => resolvePalette(settings, systemScheme),
    [settings, systemScheme]
  );

  const scaleFont = useCallback(
    (baseSize: number) => Math.round(baseSize * settings.fontScale),
    [settings.fontScale]
  );

  const announce = useCallback(
    (message: string, options: AnnounceOptions = {}) => {
      const trimmed = message.trim();
      if (!trimmed) return;

      if (typeof AccessibilityInfo.announceForAccessibility === 'function') {
        AccessibilityInfo.announceForAccessibility(trimmed);
      }

      const shouldSpeak = options.speak ?? settings.voiceFeedbackEnabled;
      if (shouldSpeak) {
        speakText(trimmed, {
          language: settings.language,
          rate: settings.speechRate,
          volume: settings.speechVolume ?? 1,
          interrupt: options.interrupt ?? true,
        });
      }
    },
    [
      settings.language,
      settings.speechRate,
      settings.speechVolume,
      settings.voiceFeedbackEnabled,
    ]
  );

  const stopSpeaking = useCallback(() => {
    stopSpeech();
  }, []);

  const triggerHaptic = useCallback(
    (kind: 'light' | 'medium' | 'success' | 'error' = 'light') => {
      if (!settings.hapticFeedbackEnabled || Platform.OS === 'web') return;
      if (kind === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      } else if (kind === 'error') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
          () => {}
        );
      } else if (kind === 'medium') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    },
    [settings.hapticFeedbackEnabled]
  );

  const value = useMemo<AccessibilityContextValue>(
    () => ({
      settings,
      palette,
      isLoaded,
      updateSettings,
      syncFromRemote,
      resetSettings,
      scaleFont,
      announce,
      stopSpeaking,
      triggerHaptic,
    }),
    [
      settings,
      palette,
      isLoaded,
      updateSettings,
      syncFromRemote,
      resetSettings,
      scaleFont,
      announce,
      stopSpeaking,
      triggerHaptic,
    ]
  );

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility(): AccessibilityContextValue {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) {
    throw new Error(
      'useAccessibility must be used within an AccessibilityProvider'
    );
  }
  return ctx;
}

