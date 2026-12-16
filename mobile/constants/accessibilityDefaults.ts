import {
  AccessibilitySettings,
  FontScaleOption,
  SpeechRateOption,
} from '@/types';

export const VALID_SPEECH_RATES: readonly SpeechRateOption[] = [0.75, 1, 1.25, 1.75, 2];

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  themeMode: 'dark',
  highContrast: false,
  fontScale: 1,
  voiceFeedbackEnabled: true,
  speechRate: 1.25,
  hapticFeedbackEnabled: true,
  reduceMotion: false,
  voiceFirstStartup: false,
  wakeWordEnabled: true,
  volumeUpCaptureEnabled: true,
  doubleVolumeUpOpenEnabled: false,
  volumeDownRepeatEnabled: true,
  talkBackCompatibilityEnabled: true,
  language: 'en',
};

export const FONT_SCALE_OPTIONS: { value: FontScaleOption; label: string; description: string }[] = [
  { value: 1, label: 'Standard', description: '1.0x base size' },
  { value: 1.2, label: 'Large', description: '1.2x larger' },
  { value: 1.4, label: 'Extra Large', description: '1.4x larger' },
  { value: 1.6, label: 'Maximum', description: '1.6x largest' },
];

export const SPEECH_RATE_OPTIONS: {
  value: SpeechRateOption;
  label: string;
  shortLabel: string;
}[] = [
  { value: 0.75, label: '0.75x – Slow', shortLabel: '0.75x' },
  { value: 1, label: '1x – Normal', shortLabel: '1x' },
  { value: 1.25, label: '1.25x – Slightly Fast', shortLabel: '1.25x' },
  { value: 1.75, label: '1.75x – Faster', shortLabel: '1.75x' },
  { value: 2, label: '2x – Maximum Speed', shortLabel: '2x' },
];

export const ASSISTIVE_NAVIGATION_DISCLAIMER = {
  title: {
    en: 'Assistive Navigation Disclaimer',
    kn: 'ಸಹಾಯಕ ನ್ಯಾವಿಗೇಷನ್ ಎಚ್ಚರಿಕೆ',
    hi: 'सहायक नेविगेशन चेतावनी',
  },
  message: {
    en: 'GPS guidance cannot detect obstacles, curbs, stairs, holes, or moving vehicles. It cannot determine whether a road is safe to cross. Always use a white cane, guide dog, or professional Orientation and Mobility skills. VisionMate navigation is an additional aid and does not replace established mobility techniques.',
    kn: 'GPS ಮಾರ್ಗದರ್ಶನವು ಅಡೆತಡೆಗಳು, ಕರ್ಬ್‌ಗಳು, ಮೆಟ್ಟಿಲುಗಳು, ಗುಂಡಿಗಳು ಅಥವಾ ಚಲಿಸುವ ವಾಹನಗಳನ್ನು ಪತ್ತೆಹಚ್ಚಲು ಸಾಧ್ಯವಿಲ್ಲ. ರಸ್ತೆ ದಾಟುವುದು ಸುರಕ್ಷಿತವೇ ಎಂಬುದನ್ನು ಇದು ನಿರ್ಧರಿಸಲಾರದು. ಯಾವಾಗಲೂ ಬಿಳಿ ಕೋಲು, ಮಾರ್ಗದರ್ಶಿ ನಾಯಿ ಅಥವಾ ವೃತ್ತಿಪರ ಓರಿಯಂಟೇಶನ್ ಮತ್ತು ಮೊಬಿಲಿಟಿ ಕೌಶಲ್ಯಗಳನ್ನು ಬಳಸಿ. VisionMate ನ್ಯಾವಿಗೇಷನ್ ಹೆಚ್ಚುವರಿ ಸಹಾಯವಾಗಿದೆ ಮತ್ತು ಸ್ಥಾಪಿತ ಚಲನಶೀಲತೆಯ ತಂತ್ರಗಳಿಗೆ ಬದಲಿಯಲ್ಲ.',
    hi: 'GPS मार्गदर्शन बाधाओं, कर्ब, सीढ़ियों, गड्ढों या चलते वाहनों का पता नहीं लगा सकता। यह तय नहीं कर सकता कि सड़क पार करना सुरक्षित है या नहीं। हमेशा सफेद छड़ी, गाइड डॉग या पेशेवर ओरिएंटेशन और मोबिलिटी कौशल का उपयोग करें। VisionMate नेविगेशन एक अतिरिक्त सहायता है और स्थापित मोबिलिटी तकनीकों की जगह नहीं लेता।',
  },
} as const;

