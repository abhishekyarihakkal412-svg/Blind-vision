import { SupportedLanguage } from './accessibility';

export const STANDARD_MEMORY_CATEGORIES = [
  'Contacts and Phone Numbers',
  'Addresses and Locations',
  'Education and Study Notes',
  'Work and Professional Information',
  'Tasks and Reminders',
  'Personal Information',
  'Important Documents',
  'General Notes',
] as const;

export type StandardMemoryCategory = (typeof STANDARD_MEMORY_CATEGORIES)[number];
export type MemoryDateFilter =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last_week'
  | 'last_month';

export interface MemoryNote {
  memoryId: string;
  userId: string;
  title: string;
  content: string;
  category: string;
  keywords: string[];
  isImportant: boolean;
  language: SupportedLanguage;
  createdAt: string;
  updatedAt: string;
  pendingSync?: boolean;
}

export interface MemoryExtractionDraft {
  title: string;
  content: string;
  category: string;
  keywords: string[];
  isImportant: boolean;
  usedAi: boolean;
}

export interface MemorySearchMatch {
  memory: MemoryNote;
  score: number;
}

export interface MemorySearchResult {
  matches: MemorySearchMatch[];
  answerText: string;
  multipleMatches: boolean;
  clarificationPrompt?: string;
  usedAi: boolean;
  isOfflineResult: boolean;
}

export interface PendingMemorySyncOp {
  op: 'upsert' | 'delete';
  memoryId: string;
  note?: MemoryNote;
  queuedAt: string;
}
