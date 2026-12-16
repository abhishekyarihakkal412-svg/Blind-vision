import { SupportedLanguage } from './accessibility';

export type DocumentKind = 'pdf' | 'image' | 'text' | 'other';

export type DocumentExtractionMethod =
  | 'pdf-text'
  | 'tesseract-ocr'
  | 'gemini-ocr'
  | 'plain-text'
  | 'preview';

export interface DocumentPage {
  pageNumber: number;
  text: string;
  exactContent?: string;
  summary?: string;
  mainTopic?: string;
  keyPoints?: string[];
  headings: string[];
  paragraphs: string[];
  tables: string[];
}

export interface DocumentListEntry {
  documentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount?: number | null;
  createdAt: string;
}

export interface SelectedDocumentFile {
  id: string;
  name: string;
  uri: string;
  mimeType: string;
  sizeBytes?: number;
  kind: DocumentKind;
  /** Present on web via expo-document-picker File API. */
  webFile?: File;
  base64?: string;
}

export interface DocumentExtractionResult {
  documentId: string;
  fileName: string;
  extractionMethod: DocumentExtractionMethod;
  extractedText: string;
  summary: string;
  keyPoints: string[];
  uncertaintyNote: string;
  isPreviewMode: boolean;
  language: SupportedLanguage;
  extractedAt: string;
  pageCount?: number;
  pages?: DocumentPage[];
  headings?: string[];
  tables?: string[];
  wasTruncated?: boolean;
}

export interface DocumentQaTurn {
  id: string;
  question: string;
  answer: string;
  confidenceNote: string;
  timestamp: string;
}
