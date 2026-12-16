/**
 * Accessibility and appearance configuration types for VisionMate.
 */

export type ThemeMode = 'dark' | 'light' | 'system';

export type FontScaleOption = 1 | 1.2 | 1.4 | 1.6;

export type SpeechRateOption = 0.75 | 1 | 1.25 | 1.75 | 2;

export type SupportedLanguage = 'en' | 'kn' | 'hi';

export interface AccessibilitySettings {
  themeMode: ThemeMode;
  highContrast: boolean;
  fontScale: FontScaleOption;
  voiceFeedbackEnabled: boolean;
  speechRate: SpeechRateOption;
  speechVolume?: number;
  hapticFeedbackEnabled: boolean;
  reduceMotion: boolean;
  voiceFirstStartup?: boolean;
  wakeWordEnabled?: boolean;
  volumeUpCaptureEnabled?: boolean;
  doubleVolumeUpOpenEnabled?: boolean;
  volumeDownRepeatEnabled?: boolean;
  talkBackCompatibilityEnabled?: boolean;
  language: SupportedLanguage;
}

export interface ThemePalette {
  mode: 'dark' | 'light';
  highContrast: boolean;
  background: string;
  backgroundGradient: [string, string, string];
  surface: string;
  surfaceElevated: string;
  surfacePressed: string;
  primary: string;
  primaryPressed: string;
  primaryText: string;
  secondary: string;
  accent: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderFocused: string;
  success: string;
  warning: string;
  danger: string;
  dangerBackground: string;
  cardGradient: [string, string];
  micIdle: [string, string];
  micListening: [string, string];
  micProcessing: [string, string];
  shadowColor: string;
}

