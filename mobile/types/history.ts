import { SupportedLanguage } from './accessibility';

export type ConversationSource = 'voice' | 'vision' | 'document' | 'work';

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface ConversationRecord {
  id: string;
  title: string;
  source: ConversationSource;
  language: SupportedLanguage;
  messages: ConversationMessage[];
  updatedAt: string;
}

