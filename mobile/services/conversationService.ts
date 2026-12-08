import {
  ConversationMessage,
  ConversationRecord,
  ConversationSource,
  SupportedLanguage,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  isRemoteToken,
} from './apiClient';
import { loadConversationHistory, saveConversationHistory } from './storage';

interface BackendConversationOut {
  id: string;
  title: string;
  source: ConversationSource;
  language: SupportedLanguage;
  messages: ConversationMessage[];
  updated_at: string;
}

export async function listConversations(
  accessToken?: string | null
): Promise<ConversationRecord[]> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/conversations`, {
        headers: buildAuthHeaders(accessToken),
      });
      if (res.ok) {
        const items = (await res.json()) as BackendConversationOut[];
        const mapped: ConversationRecord[] = items.map((item) => ({
          id: item.id,
          title: item.title,
          source: item.source,
          language: item.language,
          messages: item.messages,
          updatedAt: item.updated_at,
        }));
        await saveConversationHistory(mapped);
        return mapped;
      }
    } catch {
      // Fall back to local cache if backend is unavailable
    }
  }

  const items = await loadConversationHistory();
  return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function recordConversationTurn(params: {
  conversationId?: string;
  source: ConversationSource;
  title: string;
  userText: string;
  assistantText: string;
  language: SupportedLanguage;
}): Promise<ConversationRecord> {
  const existing = await loadConversationHistory();
  const now = new Date().toISOString();

  const newMessages: ConversationMessage[] = [
    {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      text: params.userText,
      timestamp: now,
    },
    {
      id: `msg_a_${Date.now() + 1}`,
      role: 'assistant',
      text: params.assistantText,
      timestamp: now,
    },
  ];

  const existingIndex = params.conversationId
    ? existing.findIndex((item) => item.id === params.conversationId)
    : -1;

  let savedRecord: ConversationRecord;
  let updatedList: ConversationRecord[];

  if (existingIndex >= 0) {
    const target = existing[existingIndex];
    savedRecord = {
      ...target,
      language: params.language,
      messages: [...target.messages, ...newMessages],
      updatedAt: now,
    };
    updatedList = existing.map((item, idx) =>
      idx === existingIndex ? savedRecord : item
    );
  } else {
    savedRecord = {
      id: params.conversationId ?? `conv_${Date.now()}`,
      title: params.title.trim().slice(0, 60) || 'VisionMate Conversation',
      source: params.source,
      language: params.language,
      messages: newMessages,
      updatedAt: now,
    };
    updatedList = [savedRecord, ...existing].slice(0, 50);
  }

  await saveConversationHistory(updatedList);
  return savedRecord;
}

export async function deleteConversationById(
  id: string,
  accessToken?: string | null
): Promise<ConversationRecord[]> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    await fetch(`${baseUrl}/api/conversations/${id}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(accessToken),
    }).catch(() => {});
  }

  const existing = await loadConversationHistory();
  const updated = existing
    .filter((item) => item.id !== id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  await saveConversationHistory(updated);
  return updated;
}

export async function clearAllConversations(
  accessToken?: string | null
): Promise<void> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    await fetch(`${baseUrl}/api/conversations`, {
      method: 'DELETE',
      headers: buildAuthHeaders(accessToken),
    }).catch(() => {});
  }
  await saveConversationHistory([]);
}
