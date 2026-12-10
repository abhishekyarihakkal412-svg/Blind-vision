import {
  AccessibilitySettings,
  FontScaleOption,
  SpeechRateOption,
} from '@/types';

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  themeMode: 'dark',
  highContrast: false,
  fontScale: 1,
  voiceFeedbackEnabled: true,
  speechRate: 1,
  hapticFeedbackEnabled: true,
  reduceMotion: false,
  voiceFirstStartup: false,
  wakeWordEnabled: true,
  language: 'en',
};

export const FONT_SCALE_OPTIONS: { value: FontScaleOption; label: string; description: string }[] = [
  { value: 1, label: 'Standard', description: '1.0x base size' },
  { value: 1.2, label: 'Large', description: '1.2x larger' },
  { value: 1.4, label: 'Extra Large', description: '1.4x larger' },
  { value: 1.6, label: 'Maximum', description: '1.6x largest' },
];

export const SPEECH_RATE_OPTIONS: { value: SpeechRateOption; label: string }[] = [
  { value: 0.75, label: 'Slower (0.75x)' },
  { value: 1, label: 'Normal (1.0x)' },
  { value: 1.25, label: 'Faster (1.25x)' },
];

