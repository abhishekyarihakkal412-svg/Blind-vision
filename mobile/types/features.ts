import { Ionicons } from '@expo/vector-icons';

/**
 * Identifiers for the five core VisionMate dashboard capabilities.
 */
export type FeatureId =
  | 'voice-assistant'
  | 'ai-vision'
  | 'smart-navigation'
  | 'document-reader'
  | 'work-assistant'
  | 'conversation-history'
  | 'emergency-sos'
  | 'smart-memory';

export type MicState = 'idle' | 'listening' | 'processing' | 'speaking';

export interface DashboardFeature {
  id: FeatureId;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  accessibilityHint: string;
  targetPhase: string;
  phaseSummary: string;
  accentColor: string;
  isAvailable?: boolean;
}
