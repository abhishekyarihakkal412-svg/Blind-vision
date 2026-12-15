import { DashboardFeature } from '@/types';

/**
 * Five primary capabilities required on the VisionMate Main Dashboard.
 */
export const DASHBOARD_FEATURES: DashboardFeature[] = [
  {
    id: 'voice-assistant',
    title: 'Voice Assistant',
    subtitle: 'Speak naturally to ask questions, run commands, and hear spoken answers.',
    icon: 'mic-circle-outline',
    accessibilityHint: 'Opens the Voice Assistant screen for speech input and spoken answers.',
    targetPhase: 'Active',
    phaseSummary:
      'Speech-to-text capture, multilingual voice commands (English, Kannada, Hindi), and spoken responses are active.',
    accentColor: '#38BDF8',
    isAvailable: true,
  },
  {
    id: 'ai-vision',
    title: 'AI Vision',
    subtitle: 'Capture or upload photos to receive clear scene and text descriptions.',
    icon: 'eye-outline',
    accessibilityHint: 'Opens AI Vision camera capture and image description.',
    targetPhase: 'Active',
    phaseSummary:
      'Camera capture, image picker, uncertainty disclosures, and spoken descriptions are active.',
    accentColor: '#60A5FA',
    isAvailable: true,
  },
  {
    id: 'smart-navigation',
    title: 'Smart Voice Navigation',
    subtitle: 'Search nearby places, hear walking turn directions, and track distance hands-free.',
    icon: 'navigate-circle-outline',
    accessibilityHint: 'Opens Smart Voice Navigation for location, nearby public places, and spoken walking steps.',
    targetPhase: 'Active',
    phaseSummary:
      'GPS location check, hospital/college/bus/rail search, spoken walking turns, off-route alerts, and indoor route simulation.',
    accentColor: '#22D3EE',
    isAvailable: true,
  },
  {
    id: 'document-reader',
    title: 'Document Reader',
    subtitle: 'Scan PDFs and documents with OCR, listen aloud, and ask questions.',
    icon: 'document-text-outline',
    accessibilityHint: 'Opens Document Reader to upload PDFs, images, or text files.',
    targetPhase: 'Active',
    phaseSummary:
      'Document picker, local text reading, summaries, Q&A, and spoken playback are active (server-side Tesseract OCR connects in Phase 6).',
    accentColor: '#34D399',
    isAvailable: true,
  },
  {
    id: 'work-assistant',
    title: 'Work Assistant',
    subtitle: 'Draft professional emails, build resumes, and organize tasks with confirmation.',
    icon: 'briefcase-outline',
    accessibilityHint: 'Opens Work Assistant for tasks, email drafting, and resume building.',
    targetPhase: 'Active',
    phaseSummary:
      'Resume builder, email drafting with confirmation dialogs, and personal task organizer are active.',
    accentColor: '#A78BFA',
    isAvailable: true,
  },
  {
    id: 'conversation-history',
    title: 'Conversation History',
    subtitle: 'Review past voice chats, saved summaries, and contextual follow-ups.',
    icon: 'chatbubbles-outline',
    accessibilityHint: 'Opens Conversation History to replay or delete saved interactions.',
    targetPhase: 'Active',
    phaseSummary:
      'Persistent conversation history, spoken replay, filtering, and deletion controls are active.',
    accentColor: '#FBBF24',
    isAvailable: true,
  },
  {
    id: 'smart-memory',
    title: 'Smart Memory',
    subtitle: 'Remember Everything. Retrieve Anything using voice notes and natural-language recall.',
    icon: 'bookmarks-outline',
    accessibilityHint: 'Opens Smart Memory to save personal notes by voice and ask questions to recall them.',
    targetPhase: 'Active',
    phaseSummary:
      'Voice note extraction, natural-language recall, 8 categories plus custom categories, and offline memory caching.',
    accentColor: '#38BDF8',
    isAvailable: true,
  },
  {
    id: 'emergency-sos',
    title: 'Emergency SOS & Live Location',
    subtitle: 'Notify trusted family contacts and share time-limited live GPS location.',
    icon: 'alert-circle-outline',
    accessibilityHint: 'Opens Emergency SOS controls, trusted family contacts, and live location sharing.',
    targetPhase: 'Active',
    phaseSummary:
      'Voice-triggered and tactile SOS alerts, trusted contact picker, explicit consent, and time-limited live GPS sharing.',
    accentColor: '#F87171',
    isAvailable: true,
  },
];

