import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearAllConversations,
  deleteConversationById,
  listConversations,
  speakText,
  stopSpeech,
} from '@/services';
import { ConversationRecord, ConversationSource } from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';

export type HistoryFilter = 'all' | ConversationSource;

/**
 * Manages persisted conversation history, filtering, spoken replay,
 * and individual or bulk data deletion controls.
 */
export function useConversationHistory() {
  const { settings, announce, triggerHaptic } = useAccessibility();
  const { session } = useAuth();

  const [records, setRecords] = useState<ConversationRecord[]>([]);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const loaded = await listConversations(session?.accessToken);
      setRecords(loaded);
    } finally {
      setIsLoading(false);
    }
  }, [session?.accessToken]);

  useEffect(() => {
    refresh();
    return () => {
      stopSpeech();
    };
  }, [refresh]);

  const filteredRecords = useMemo(() => {
    if (filter === 'all') return records;
    return records.filter((item) => item.source === filter);
  }, [filter, records]);

  const stopAudio = useCallback(() => {
    stopSpeech();
    setSpeakingId(null);
  }, []);

  const readRecordAloud = useCallback(
    (record: ConversationRecord) => {
      const spokenText = record.messages
        .map((m) => `${m.role === 'user' ? 'You asked' : 'VisionMate replied'}: ${m.text}`)
        .join('. ');

      if (!settings.voiceFeedbackEnabled) {
        announce(spokenText, { speak: false });
        return;
      }

      setSpeakingId(record.id);
      speakText(spokenText, {
        language: record.language,
        rate: settings.speechRate,
        interrupt: true,
        onDone: () => setSpeakingId(null),
        onError: () => setSpeakingId(null),
      });
    },
    [announce, settings.speechRate, settings.voiceFeedbackEnabled]
  );

  const deleteRecord = useCallback(
    async (id: string) => {
      stopAudio();
      const updated = await deleteConversationById(id, session?.accessToken);
      setRecords(updated);
      triggerHaptic('light');
      announce('Conversation deleted.', { speak: false });
    },
    [announce, session?.accessToken, stopAudio, triggerHaptic]
  );

  const clearAll = useCallback(async () => {
    stopAudio();
    await clearAllConversations(session?.accessToken);
    setRecords([]);
    triggerHaptic('success');
    announce('All conversation history cleared.');
  }, [announce, session?.accessToken, stopAudio, triggerHaptic]);

  return {
    records,
    filteredRecords,
    filter,
    setFilter,
    isLoading,
    speakingId,
    refresh,
    readRecordAloud,
    stopAudio,
    deleteRecord,
    clearAll,
  };
}

