import {
  ScreenId,
  SupportedLanguage,
  VoiceIntentType,
  VoiceTurn,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  parseErrorResponse,
} from './apiClient';

interface BackendChatResponse {
  conversation_id: string;
  reply: string;
  language: SupportedLanguage;
  used_ai: boolean;
}

export interface BackendCommandResponse {
  intent: VoiceIntentType | string;
  response_text: string;
  target_route?: string | null;
  action_type?: string | null;
  conversation_id?: string | null;
  params?: Record<string, unknown>;
  requires_confirmation?: boolean;
  confidence?: number;
  used_ai?: boolean;
}

export async function sendAssistantChat(params: {
  message: string;
  language: SupportedLanguage;
  history: VoiceTurn[];
  conversationId?: string;
  accessToken?: string | null;
}): Promise<BackendChatResponse | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return null;

  const res = await fetch(`${baseUrl}/api/assistant/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(params.accessToken),
    },
    body: JSON.stringify({
      message: params.message,
      language: params.language,
      conversation_id: params.conversationId,
      history: params.history.slice(-8).map((turn) => ({
        role: turn.role,
        text: turn.text,
      })),
    }),
  });

  if (!res.ok) {
    const msg = await parseErrorResponse(
      res,
      `Assistant chat failed (${res.status}).`
    );
    throw new Error(msg);
  }

  return (await res.json()) as BackendChatResponse;
}

/**
 * Calls the FastAPI NLU classifier (/api/assistant/command) when local rules
 * do not resolve a natural-language utterance.
 */
export async function parseRemoteVoiceCommand(params: {
  command: string;
  language: SupportedLanguage;
  conversationId?: string;
  lastIntent?: string;
  currentScreen?: ScreenId;
  hasPendingConfirmation?: boolean;
  accessToken?: string | null;
}): Promise<BackendCommandResponse | null> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return null;

  const res = await fetch(`${baseUrl}/api/assistant/command`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(params.accessToken),
    },
    body: JSON.stringify({
      command: params.command,
      language: params.language,
      conversation_id: params.conversationId,
      last_intent: params.lastIntent,
      current_screen: params.currentScreen,
      context: {
        has_pending_confirmation: Boolean(params.hasPendingConfirmation),
      },
    }),
  });

  if (!res.ok) {
    return null;
  }

  return (await res.json()) as BackendCommandResponse;
}
