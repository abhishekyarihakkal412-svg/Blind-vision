import { AppState, Platform } from 'react-native';
import * as Speech from 'expo-speech';
import { SUPPORTED_LANGUAGES } from '@/constants';
import { SpeechRateOption, SupportedLanguage } from '@/types';

export interface SpeakOptions {
  language?: SupportedLanguage;
  rate?: SpeechRateOption;
  volume?: number;
  interrupt?: boolean;
  onDone?: () => void;
  onError?: () => void;
}

type SpeechPlaybackListener = (isSpeaking: boolean) => void;
const playbackListeners = new Set<SpeechPlaybackListener>();
let activeSpeechToken = 0;
let currentlySpeaking = false;
let lastSpokenText = '';
let appStateSubscriptionRegistered = false;

function ensureAppStateInterruptionGuard(): void {
  if (appStateSubscriptionRegistered || Platform.OS === 'web') return;
  if (typeof AppState?.addEventListener !== 'function') return;
  appStateSubscriptionRegistered = true;
  AppState.addEventListener('change', (nextState) => {
    if ((nextState === 'background' || nextState === 'inactive') && currentlySpeaking) {
      void stopSpeech();
    }
  });
}

export function getLastSpokenText(): string {
  return lastSpokenText;
}

function notifyPlayback(next: boolean): void {
  if (currentlySpeaking === next) return;
  currentlySpeaking = next;
  playbackListeners.forEach((listener) => listener(next));
}

export function subscribeSpeechPlayback(
  listener: SpeechPlaybackListener
): () => void {
  playbackListeners.add(listener);
  return () => {
    playbackListeners.delete(listener);
  };
}

export function isSpeechPlaying(): boolean {
  return currentlySpeaking;
}

/**
 * Reads text aloud via expo-speech using the user's configured locale, rate, and volume,
 * keeping global speech playback state synchronized across all screens.
 */
export async function speakText(
  text: string,
  options: SpeakOptions = {}
): Promise<void> {
    const trimmed = text.trim();
  if (!trimmed) return;
  ensureAppStateInterruptionGuard();
  lastSpokenText = trimmed;

  const {
    language = 'en',
    rate = 1,
    volume = 1,
    interrupt = true,
    onDone,
    onError,
  } = options;

  const token = ++activeSpeechToken;

  try {
    if (interrupt && currentlySpeaking) {
      await Speech.stop();
      if (Platform.OS === 'web') {
        await new Promise((resolve) => setTimeout(resolve, 35));
      }
      if (token !== activeSpeechToken) return;
    }
    const locale = SUPPORTED_LANGUAGES[language].speechLocale;
    let settled = false;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    const clearWatchdog = () => {
      if (watchdog) {
        clearTimeout(watchdog);
        watchdog = null;
      }
    };
    const finishSpeech = (errored = false) => {
      if (settled) return;
      settled = true;
      clearWatchdog();
      if (token === activeSpeechToken) {
        notifyPlayback(false);
      }
      if (errored) {
        onError?.();
      } else {
        onDone?.();
      }
    };

    // Guard against browsers (Chrome/Edge speechSynthesis) occasionally failing to fire onend
    const estimatedMs = Math.max(2500, Math.min(20000, Math.round((trimmed.length * 85) / Math.max(0.75, rate)) + 1500));
    watchdog = setTimeout(() => {
      finishSpeech(false);
    }, estimatedMs);
    if (typeof (watchdog as unknown as { unref?: () => void }).unref === 'function') {
      (watchdog as unknown as { unref: () => void }).unref();
    }

    notifyPlayback(true);
    Speech.speak(trimmed, {
      language: locale,
      rate,
      volume: Math.max(0.1, Math.min(1.0, volume)),
      pitch: 1.0,
      onDone: () => finishSpeech(false),
      onStopped: () => finishSpeech(false),
      onError: () => finishSpeech(true),
    });
  } catch {
    if (token === activeSpeechToken) {
      notifyPlayback(false);
    }
    onError?.();
  }
}

export async function stopSpeech(): Promise<void> {
  activeSpeechToken += 1;
  notifyPlayback(false);
  try {
    await Speech.stop();
  } catch {
    // Ignore stop errors if speech engine was not active.
  }
}
