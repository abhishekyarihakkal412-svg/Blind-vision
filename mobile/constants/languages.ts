import { SupportedLanguage } from '@/types';

export interface LanguageConfig {
  code: SupportedLanguage;
  speechLocale: string;
  name: string;
  nativeName: string;
  greeting: string;
  sampleVoicePhrase: string;
}

export const SUPPORTED_LANGUAGES: Record<SupportedLanguage, LanguageConfig> = {
  en: {
    code: 'en',
    speechLocale: 'en-IN',
    name: 'English',
    nativeName: 'English',
    greeting: 'Welcome to VisionMate',
    sampleVoicePhrase:
      'VisionMate voice feedback is active in English. Tap any card or press the microphone button to begin.',
  },
  kn: {
    code: 'kn',
    speechLocale: 'kn-IN',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    greeting: 'ವಿಷನ್‌ಮೇಟ್‌ಗೆ ಸ್ವಾಗತ',
    sampleVoicePhrase:
      'ವಿಷನ್‌ಮೇಟ್ ಧ್ವನಿ ಪ್ರತಿಕ್ರಿಯೆ ಕನ್ನಡದಲ್ಲಿ ಸಕ್ರಿಯವಾಗಿದೆ.',
  },
  hi: {
    code: 'hi',
    speechLocale: 'hi-IN',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    greeting: 'विज़नमेट में आपका स्वागत है',
    sampleVoicePhrase:
      'विज़नमेट वॉयस फीडबैक हिन्दी में सक्रिय है।',
  },
};

export const LANGUAGE_LIST: LanguageConfig[] = [
  SUPPORTED_LANGUAGES.en,
  SUPPORTED_LANGUAGES.kn,
  SUPPORTED_LANGUAGES.hi,
];

