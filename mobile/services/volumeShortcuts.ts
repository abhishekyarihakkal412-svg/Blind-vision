import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

export interface VolumeShortcutConfig {
  aiVisionActive: boolean;
  volumeUpCaptureEnabled: boolean;
  volumeDownRepeatEnabled: boolean;
  doubleVolumeUpOpenEnabled: boolean;
}

interface NativeVolumeShortcutsModule {
  setConfig?: (config: VolumeShortcutConfig) => void;
  isSupported?: () => Promise<boolean>;
  isAccessibilityShortcutEnabled?: () => Promise<boolean>;
  openAccessibilitySettings?: () => Promise<boolean>;
  addListener?: (eventName: string) => void;
  removeListeners?: (count: number) => void;
}

const nativeModule: NativeVolumeShortcutsModule | undefined =
  Platform.OS === 'android'
    ? (NativeModules.VolumeShortcuts as NativeVolumeShortcutsModule | undefined)
    : undefined;

const emitter = nativeModule
  ? new NativeEventEmitter(nativeModule as any)
  : null;

const DEBOUNCE_MS = 900;
let lastVolumeUpHandledAt = 0;
let lastVolumeDownHandledAt = 0;

/**
 * Returns true only when running inside an Android Development / Production build
 * containing the native VolumeShortcutsModule (false on Expo Go and Web).
 */
export function isVolumeShortcutNativeAvailable(): boolean {
  return Boolean(Platform.OS === 'android' && nativeModule?.setConfig);
}

/**
 * Background AccessibilityService for double-press Volume Up is temporarily disabled
 * in this diagnostic build.
 */
export function isDoublePressOpenShortcutSupported(): boolean {
  return false;
}

export async function checkAccessibilityShortcutServiceEnabled(): Promise<boolean> {
  return false;
}

export async function openAndroidAccessibilitySettings(): Promise<boolean> {
  return false;
}

export function syncVolumeShortcutConfig(config: VolumeShortcutConfig): void {
  if (!nativeModule?.setConfig) return;
  try {
    nativeModule.setConfig(config);
  } catch {
    // No-op if native module is unavailable in Expo Go
  }
}

export function subscribeVolumeShortcuts(handlers: {
  onVolumeUpCapture?: () => void;
  onVolumeDownRepeat?: () => void;
  onDoubleVolumeUpOpen?: () => void;
}): () => void {
  if (!emitter) {
    return () => {};
  }

  const subs = [
    emitter.addListener('VolumeUpCapture', () => {
      const now = Date.now();
      if (now - lastVolumeUpHandledAt < DEBOUNCE_MS) return;
      lastVolumeUpHandledAt = now;
      handlers.onVolumeUpCapture?.();
    }),
    emitter.addListener('VolumeDownRepeat', () => {
      const now = Date.now();
      if (now - lastVolumeDownHandledAt < DEBOUNCE_MS) return;
      lastVolumeDownHandledAt = now;
      handlers.onVolumeDownRepeat?.();
    }),
    emitter.addListener('DoubleVolumeUpOpen', () => {
      handlers.onDoubleVolumeUpOpen?.();
    }),
  ];

  return () => {
    subs.forEach((s) => s.remove());
  };
}
