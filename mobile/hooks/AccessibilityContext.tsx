import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
  VALID_SPEECH_RATES,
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
import { AccessibilitySettings, SpeechRateOption, ThemePalette } from '@/types';

interface AnnounceOptions {
  speak?: boolean;
  interrupt?: boolean;
  rate?: SpeechRateOption;
  force?: boolean;
}

interface AccessibilityContextValue {
  settings: AccessibilitySettings;
  palette: ThemePalette;
  isLoaded: boolean;
  isScreenReaderActive: boolean;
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
  const settingsRef = useRef<AccessibilitySettings>(DEFAULT_ACCESSIBILITY_SETTINGS);
  settingsRef.current = settings;
  const [isLoaded, setIsLoaded] = useState(false);
  const [isScreenReaderActive, setIsScreenReaderActive] = useState(false);
  const lastAnnouncementRef = useRef<{ message: string; at: number }>({ message: '', at: 0 });

  const normalizeSpeechRate = (rate: unknown): SpeechRateOption =>
    VALID_SPEECH_RATES.includes(rate as SpeechRateOption)
      ? (rate as SpeechRateOption)
      : DEFAULT_ACCESSIBILITY_SETTINGS.speechRate;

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
      const merged = {
        ...settingsRef.current,
        ...saved,
        speechRate: saved?.speechRate
          ? normalizeSpeechRate(saved.speechRate)
          : settingsRef.current.speechRate,
        reduceMotion: saved?.reduceMotion ?? systemReduceMotion,
      };
      settingsRef.current = merged;
      setSettings(merged);
      setIsLoaded(true);
    }

    hydrate();
    let srSub: { remove?: () => void } | undefined;
    if (typeof AccessibilityInfo.isScreenReaderEnabled === 'function') {
      AccessibilityInfo.isScreenReaderEnabled()
        .then((enabled) => {
          if (mounted) setIsScreenReaderActive(Boolean(enabled));
        })
        .catch(() => {});
    }
    if (typeof AccessibilityInfo.addEventListener === 'function') {
      srSub = AccessibilityInfo.addEventListener('screenReaderChanged', (enabled) => {
        if (mounted) setIsScreenReaderActive(Boolean(enabled));
      });
    }
    return () => {
      mounted = false;
      srSub?.remove?.();
    };
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AccessibilitySettings>) => {
      const normalizedPatch: Partial<AccessibilitySettings> =
        patch.speechRate !== undefined
          ? { ...patch, speechRate: normalizeSpeechRate(patch.speechRate) }
          : patch;
      const nextSnapshot: AccessibilitySettings = {
        ...settingsRef.current,
        ...normalizedPatch,
      };
      settingsRef.current = nextSnapshot;
      setSettings(nextSnapshot);
      await saveAccessibilitySettings(nextSnapshot).catch(() => {});

      const session = await loadAuthSession();
      if (session?.accessToken) {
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
      const merged: AccessibilitySettings = {
        ...settingsRef.current,
        ...preferences,
        speechRate:
          preferences.speechRate !== undefined
            ? normalizeSpeechRate(preferences.speechRate)
            : settingsRef.current.speechRate,
      };
      settingsRef.current = merged;
      setSettings(merged);
      saveAccessibilitySettings(merged).catch(() => {});
      return true;
    },
    []
  );

  const resetSettings = useCallback(async () => {
    settingsRef.current = DEFAULT_ACCESSIBILITY_SETTINGS;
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

      const now = Date.now();
      if (
        !options.force &&
        lastAnnouncementRef.current.message === trimmed &&
        now - lastAnnouncementRef.current.at < 1200
      ) {
        return;
      }
      lastAnnouncementRef.current = { message: trimmed, at: now };

      const current = settingsRef.current;
      const talkBackDefer =
        isScreenReaderActive &&
        (current.talkBackCompatibilityEnabled ?? true) &&
        options.speak !== true;
      const shouldSpeak = !talkBackDefer && (options.speak ?? current.voiceFeedbackEnabled);
      if (shouldSpeak) {
        speakText(trimmed, {
          language: current.language,
          rate: options.rate ?? current.speechRate,
          volume: current.speechVolume ?? 1,
          interrupt: options.interrupt ?? true,
        });
      } else if (typeof AccessibilityInfo.announceForAccessibility === 'function') {
        AccessibilityInfo.announceForAccessibility(trimmed);
      }
    },
    [isScreenReaderActive]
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
      isScreenReaderActive,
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
      isScreenReaderActive,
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

