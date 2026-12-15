import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createUserMemory,
  deleteMemoriesByDateRange,
  deleteUserMemory,
  extractMemoryStructured,
  fetchUserMemories,
  searchUserMemories,
  updateUserMemory,
} from '@/services';
import {
  MemoryDateFilter,
  MemoryExtractionDraft,
  MemoryNote,
  MemorySearchResult,
  STANDARD_MEMORY_CATEGORIES,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';

interface MemoryContextValue {
  memories: MemoryNote[];
  allCategories: string[];
  isLoading: boolean;
  isOffline: boolean;
  pendingSyncCount: number;
  lastAnswerText: string;
  extractFromVoice: (utterance: string) => Promise<MemoryExtractionDraft>;
  saveMemory: (input: {
    title: string;
    content: string;
    category: string;
    keywords?: string[];
    isImportant?: boolean;
  }) => Promise<MemoryNote>;
  editMemory: (
    memoryId: string,
    patch: Partial<Pick<MemoryNote, 'title' | 'content' | 'category' | 'keywords' | 'isImportant'>>
  ) => Promise<MemoryNote | null>;
  removeMemory: (memoryId: string) => Promise<void>;
  removeMemoriesByDate: (dateFilter: MemoryDateFilter) => Promise<number>;
  recallMemories: (
    query: string,
    options?: {
      category?: string;
      dateFilter?: MemoryDateFilter;
      importantOnly?: boolean;
    }
  ) => Promise<MemorySearchResult>;
  refreshMemories: () => Promise<void>;
}

const MemoryContext = createContext<MemoryContextValue | null>(null);

export function MemoryProvider({ children }: { children: React.ReactNode }) {
  const { settings } = useAccessibility();
  const { session } = useAuth();

  const userId = session?.user.id ?? 'guest_local';
  const accessToken = session?.accessToken;

  const [memories, setMemories] = useState<MemoryNote[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastAnswerText, setLastAnswerText] = useState('');

  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  const langRef = useRef(settings.language);
  langRef.current = settings.language;

  const refreshMemories = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchUserMemories(userIdRef.current, tokenRef.current);
      setMemories(res.memories);
      setIsOffline(res.isOffline);
      setPendingSyncCount(res.pendingSyncCount);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMemories();
  }, [refreshMemories, userId, accessToken]);

  const allCategories = useMemo(() => {
    const set = new Set<string>(STANDARD_MEMORY_CATEGORIES);
    for (const m of memories) {
      if (m.category.trim()) set.add(m.category.trim());
    }
    return Array.from(set);
  }, [memories]);

  const extractFromVoice = useCallback(async (utterance: string) => {
    return extractMemoryStructured(utterance, langRef.current, tokenRef.current);
  }, []);

  const saveMemory = useCallback(
    async (input: {
      title: string;
      content: string;
      category: string;
      keywords?: string[];
      isImportant?: boolean;
    }) => {
      const res = await createUserMemory(
        userIdRef.current,
        {
          ...input,
          language: langRef.current,
        },
        tokenRef.current
      );
      setMemories(res.allMemories);
      setIsOffline(res.savedOffline);
      return res.note;
    },
    []
  );

  const editMemory = useCallback(
    async (
      memoryId: string,
      patch: Partial<
        Pick<MemoryNote, 'title' | 'content' | 'category' | 'keywords' | 'isImportant'>
      >
    ) => {
      const res = await updateUserMemory(
        userIdRef.current,
        memoryId,
        { ...patch, language: langRef.current },
        tokenRef.current
      );
      setMemories(res.allMemories);
      setIsOffline(res.savedOffline);
      return res.note;
    },
    []
  );

  const removeMemory = useCallback(async (memoryId: string) => {
    const res = await deleteUserMemory(
      userIdRef.current,
      memoryId,
      tokenRef.current
    );
    setMemories(res.allMemories);
    setIsOffline(res.deletedOffline);
  }, []);

  const removeMemoriesByDate = useCallback(
    async (dateFilter: MemoryDateFilter) => {
      const res = await deleteMemoriesByDateRange(
        userIdRef.current,
        dateFilter,
        tokenRef.current
      );
      setMemories(res.allMemories);
      return res.deletedCount;
    },
    []
  );

  const recallMemories = useCallback(
    async (
      query: string,
      options?: {
        category?: string;
        dateFilter?: MemoryDateFilter;
        importantOnly?: boolean;
      }
    ) => {
      const res = await searchUserMemories(
        userIdRef.current,
        query,
        {
          category: options?.category,
          dateFilter: options?.dateFilter,
          importantOnly: options?.importantOnly,
          language: langRef.current,
        },
        tokenRef.current
      );
      setLastAnswerText(res.answerText);
      setIsOffline(res.isOfflineResult);
      return res;
    },
    []
  );

  return (
    <MemoryContext.Provider
      value={{
        memories,
        allCategories,
        isLoading,
        isOffline,
        pendingSyncCount,
        lastAnswerText,
        extractFromVoice,
        saveMemory,
        editMemory,
        removeMemory,
        removeMemoriesByDate,
        recallMemories,
        refreshMemories,
      }}
    >
      {children}
    </MemoryContext.Provider>
  );
}

export function useMemory(): MemoryContextValue {
  const ctx = useContext(MemoryContext);
  if (!ctx) {
    throw new Error('useMemory must be used inside MemoryProvider');
  }
  return ctx;
}
