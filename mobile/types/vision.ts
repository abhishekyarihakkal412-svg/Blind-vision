import { SupportedLanguage } from './accessibility';

export type VisionFocusMode = 'general' | 'read-text' | 'identify-object';

export type VisionConfidence = 'high' | 'moderate' | 'low' | 'preview';

export interface SelectedVisionImage {
  uri: string;
  width?: number;
  height?: number;
  mimeType?: string;
  fileName?: string;
  base64?: string;
  source: 'camera' | 'gallery';
}

export interface VisionAnalysisResult {
  id: string;
  description: string;
  detectedText?: string;
  confidence: VisionConfidence;
  uncertaintyNote: string;
  isPreviewMode: boolean;
  language: SupportedLanguage;
  analyzedAt: string;
  focusMode: VisionFocusMode;
}

