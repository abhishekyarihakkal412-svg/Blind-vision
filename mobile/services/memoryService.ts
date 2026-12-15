import {
  MemoryDateFilter,
  MemoryExtractionDraft,
  MemoryNote,
  MemorySearchMatch,
  MemorySearchResult,
  PendingMemorySyncOp,
  SupportedLanguage,
} from '@/types';
import {
  buildAuthHeaders,
  getApiBaseUrl,
  isRemoteToken,
} from './apiClient';
import {
  loadPendingMemorySync,
  loadUserMemoriesCache,
  savePendingMemorySync,
  saveUserMemoriesCache,
} from './storage';

const STOP_WORDS = new Set([
  'what', 'was', 'were', 'the', 'a', 'an', 'did', 'do', 'does', 'i', 'me', 'my',
  'you', 'your', 'is', 'are', 'it', 'that', 'this', 'those', 'these', 'to', 'of',
  'in', 'on', 'for', 'about', 'with', 'from', 'save', 'saved', 'remember', 'note',
  'notes', 'memory', 'memories', 'find', 'show', 'give', 'tell', 'read', 'get',
  'everything', 'all', 'information', 'info', 'which', 'when', 'where', 'who',
  'told', 'please', 'yesterday', 'today', 'last', 'week', 'month', 'important',
]);

const SYNONYM_GROUPS: string[][] = [
  ['phone', 'number', 'contact', 'mobile', 'call', 'telephone'],
  ['address', 'location', 'place', 'residence', 'home', 'college'],
  ['assignment', 'deadline', 'due', 'homework', 'project', 'submission', 'exam'],
  ['meeting', 'schedule', 'appointment', 'calendar'],
  ['document', 'passport', 'aadhaar', 'pan', 'id', 'certificate'],
];

interface BackendMemoryOut {
  memory_id: string;
  user_id: string;
  title: string;
  content: string;
  category: string;
  keywords: string[];
  is_important: boolean;
  language: SupportedLanguage;
  created_at: string;
  updated_at: string;
}

interface BackendExtractOut {
  title: string;
  content: string;
  category: string;
  keywords: string[];
  is_important: boolean;
  used_ai: boolean;
}

interface BackendSearchOut {
  matches: Array<{ memory: BackendMemoryOut; score: number }>;
  answer_text: string;
  multiple_matches: boolean;
  clarification_prompt?: string | null;
  used_ai: boolean;
}

function mapMemoryFromBackend(raw: BackendMemoryOut): MemoryNote {
  return {
    memoryId: raw.memory_id,
    userId: raw.user_id,
    title: raw.title,
    content: raw.content,
    category: raw.category,
    keywords: raw.keywords ?? [],
    isImportant: Boolean(raw.is_important),
    language: raw.language ?? 'en',
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    pendingSync: false,
  };
}

function localizedMemText(
  lang: SupportedLanguage,
  en: string,
  kn: string,
  hi: string
): string {
  if (lang === 'kn') return kn;
  if (lang === 'hi') return hi;
  return en;
}

function tokenizeText(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return matches.filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function expandTokens(tokens: string[]): string[] {
  const seen = new Set(tokens);
  const out = [...tokens];
  for (const tok of tokens) {
    for (const group of SYNONYM_GROUPS) {
      if (group.includes(tok)) {
        for (const alt of group) {
          if (!seen.has(alt)) {
            seen.add(alt);
            out.push(alt);
          }
        }
      }
    }
  }
  return out;
}

export function extractMemoryLocally(utterance: string): MemoryExtractionDraft {
  const cleaned = utterance.trim();
  const lower = cleaned.toLowerCase();
  const content =
    cleaned
      .replace(
        /^(?:please\s+)?(?:remember(?:\s+that)?|save(?:\s+this(?:\s+information)?(?:\s+as\s+(?:an?\s+)?important\s+note)?(?:\s*:)?)|note(?:\s+down)?)\s*[:,-]?\s*/i,
        ''
      )
      .trim() || cleaned;

  const isImportant =
    lower.includes('important') ||
    lower.includes('urgent') ||
    lower.includes('critical') ||
    lower.includes('ಪ್ರಮುಖ') ||
    lower.includes('महत्वपूर्ण');

  let category = 'General Notes';
  let title = content.slice(0, 55).replace(/[.,!?]+$/, '') || 'Saved memory';

  const hasPhone =
    /(\+?\d[\d\s-]{6,15}\d)/.test(cleaned) ||
    lower.includes('phone') ||
    lower.includes('number') ||
    lower.includes('contact') ||
    lower.includes('ಫೋನ್') ||
    lower.includes('फ़ोन');

  if (hasPhone) {
    category = 'Contacts and Phone Numbers';
    const nameMatch =
      cleaned.match(
        /(?:belongs to|for|of)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/
      ) || cleaned.match(/\b([A-Z][a-zA-Z]+)'s\s+(?:phone|number|contact)/);
    const person = nameMatch?.[1]?.trim();
    title = person ? `${person}'s phone number` : 'Saved phone number';
  } else if (
    lower.includes('address') ||
    lower.includes('location') ||
    lower.includes('ವಿಳಾಸ') ||
    lower.includes('पता')
  ) {
    category = 'Addresses and Locations';
    title = lower.includes('college')
      ? 'College address'
      : lower.includes('home')
        ? 'Home address'
        : 'Saved address';
  } else if (
    lower.includes('assignment') ||
    lower.includes('exam') ||
    lower.includes('college') ||
    lower.includes('study') ||
    lower.includes('homework')
  ) {
    category = 'Education and Study Notes';
    title =
      lower.includes('assignment') || lower.includes('due')
        ? 'Assignment deadline'
        : 'Study note';
  } else if (
    lower.includes('meeting') ||
    lower.includes('office') ||
    lower.includes('work') ||
    lower.includes('client')
  ) {
    category = 'Work and Professional Information';
    title = 'Work note';
  } else if (
    lower.includes('remind') ||
    lower.includes('task') ||
    lower.includes('deadline') ||
    lower.includes('due')
  ) {
    category = 'Tasks and Reminders';
    title = 'Reminder note';
  } else if (
    lower.includes('passport') ||
    lower.includes('aadhaar') ||
    lower.includes('document') ||
    lower.includes('certificate')
  ) {
    category = 'Important Documents';
    title = 'Document reference';
  } else if (
    lower.includes('birthday') ||
    lower.includes('blood group') ||
    lower.includes('medicine') ||
    lower.includes('personal')
  ) {
    category = 'Personal Information';
    title = 'Personal information';
  }

  return {
    title,
    content,
    category,
    keywords: tokenizeText(`${title} ${content}`).slice(0, 10),
    isImportant,
    usedAi: false,
  };
}

export async function extractMemoryStructured(
  utterance: string,
  language: SupportedLanguage,
  accessToken?: string | null
): Promise<MemoryExtractionDraft> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/memory/extract`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(accessToken),
        },
        body: JSON.stringify({ utterance, language }),
      });
      if (res.ok) {
        const data = (await res.json()) as BackendExtractOut;
        return {
          title: data.title,
          content: data.content,
          category: data.category,
          keywords: data.keywords ?? [],
          isImportant: Boolean(data.is_important),
          usedAi: Boolean(data.used_ai),
        };
      }
    } catch {
      // Fall back to local deterministic extractor
    }
  }
  return extractMemoryLocally(utterance);
}

export function matchesMemoryDateFilter(
  note: MemoryNote,
  dateFilter: MemoryDateFilter,
  now: Date = new Date()
): boolean {
  if (dateFilter === 'all') return true;
  const raw = note.createdAt || note.updatedAt;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return false;

  const todayStart = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const noteDayStart = Date.UTC(
    dt.getUTCFullYear(),
    dt.getUTCMonth(),
    dt.getUTCDate()
  );
  const dayDiff = Math.round((todayStart - noteDayStart) / 86400000);

  if (dateFilter === 'today') return dayDiff === 0;
  if (dateFilter === 'yesterday') return dayDiff === 1;
  if (dateFilter === 'last_week') return dayDiff >= 0 && dayDiff <= 14;
  if (dateFilter === 'last_month') {
    const prevMonth =
      now.getUTCMonth() === 0 ? 11 : now.getUTCMonth() - 1;
    const prevYear =
      now.getUTCMonth() === 0
        ? now.getUTCFullYear() - 1
        : now.getUTCFullYear();
    const isPrevCalendarMonth =
      dt.getUTCFullYear() === prevYear && dt.getUTCMonth() === prevMonth;
    return isPrevCalendarMonth || (dayDiff >= 14 && dayDiff <= 62);
  }
  return true;
}

function inferLocalQueryFilters(query: string): {
  dateFilter: MemoryDateFilter;
  categoryHint?: string;
  importantOnly: boolean;
} {
  const lower = query.toLowerCase();
  let dateFilter: MemoryDateFilter = 'all';
  if (lower.includes('yesterday') || lower.includes('ನಿನ್ನೆ') || lower.includes('कल')) {
    dateFilter = 'yesterday';
  } else if (lower.includes('today') || lower.includes('ಇಂದು') || lower.includes('आज')) {
    dateFilter = 'today';
  } else if (
    lower.includes('last week') ||
    lower.includes('this week') ||
    lower.includes('ಕಳೆದ ವಾರ') ||
    lower.includes('पिछले हफ्ते')
  ) {
    dateFilter = 'last_week';
  } else if (
    lower.includes('last month') ||
    lower.includes('ಕಳೆದ ತಿಂಗಳು') ||
    lower.includes('पिछले महीने')
  ) {
    dateFilter = 'last_month';
  }

  const importantOnly =
    lower.includes('important') ||
    lower.includes('ಪ್ರಮುಖ') ||
    lower.includes('महत्वपूर्ण');

  let categoryHint: string | undefined;
  if (lower.includes('phone') || lower.includes('number') || lower.includes('contact')) {
    categoryHint = 'Contacts and Phone Numbers';
  } else if (lower.includes('address') || lower.includes('location')) {
    categoryHint = 'Addresses and Locations';
  } else if (
    lower.includes('assignment') ||
    lower.includes('deadline') ||
    lower.includes('college') ||
    lower.includes('study')
  ) {
    categoryHint = 'Education and Study Notes';
  }

  return { dateFilter, categoryHint, importantOnly };
}

export function searchMemoriesLocally(
  memories: MemoryNote[],
  query: string,
  options: {
    category?: string;
    dateFilter?: MemoryDateFilter;
    importantOnly?: boolean;
    language?: SupportedLanguage;
    limit?: number;
    now?: Date;
  } = {}
): MemorySearchResult {
  const language = options.language ?? 'en';
  const inferred = inferLocalQueryFilters(query);
  const dateFilter =
    options.dateFilter && options.dateFilter !== 'all'
      ? options.dateFilter
      : inferred.dateFilter;
  const categoryFilter = options.category || inferred.categoryHint;
  const importantOnly = options.importantOnly ?? inferred.importantOnly;

  const baseTokens = tokenizeText(query);
  const expanded = expandTokens(baseTokens);

  const scored: MemorySearchMatch[] = [];
  for (const note of memories) {
    if (!matchesMemoryDateFilter(note, dateFilter, options.now)) continue;
    if (importantOnly && !note.isImportant) continue;
    if (options.category && note.category !== options.category) continue;

    const titleL = note.title.toLowerCase();
    const contentL = note.content.toLowerCase();
    const kwList = note.keywords.map((k) => k.toLowerCase());
    const combined = `${titleL} ${contentL} ${kwList.join(' ')} ${note.category.toLowerCase()}`;

    let score = 0;
    if (baseTokens.length > 0) {
      for (const tok of baseTokens) {
        if (titleL.includes(tok)) score += 30;
        if (kwList.some((k) => k.includes(tok))) score += 22;
        if (contentL.includes(tok)) score += 18;
      }
      for (const alt of expanded) {
        if (!baseTokens.includes(alt) && combined.includes(alt)) {
          score += 8;
        }
      }
      if (categoryFilter && note.category === categoryFilter) {
        score += 12;
      }
    } else {
      score = 20;
      if (categoryFilter && note.category === categoryFilter) {
        score += 15;
      }
    }

    if (score > 0) {
      scored.push({ memory: note, score });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score || b.memory.updatedAt.localeCompare(a.memory.updatedAt)
  );
  const topMatches = scored.slice(0, options.limit ?? 10);

  if (topMatches.length === 0) {
    return {
      matches: [],
      answerText: localizedMemText(
        language,
        "I couldn't find that information in your saved memories.",
        'ನಿಮ್ಮ ಉಳಿಸಿದ ನೆನಪುಗಳಲ್ಲಿ ಆ ಮಾಹಿತಿ ಕಂಡುಬಂದಿಲ್ಲ.',
        'मुझे आपकी सहेजी गई यादों में वह जानकारी नहीं मिली।'
      ),
      multipleMatches: false,
      usedAi: false,
      isOfflineResult: true,
    };
  }

  const askAll =
    query.toLowerCase().includes('everything') ||
    query.toLowerCase().includes('show me all') ||
    query.toLowerCase().includes('recent notes') ||
    query.toLowerCase().includes('saved addresses');

  if (
    !askAll &&
    topMatches.length > 1 &&
    topMatches[1].score >= topMatches[0].score * 0.78
  ) {
    const optionsText = topMatches
      .slice(0, 3)
      .map((m, i) => `${i + 1}. ${m.memory.title}: ${m.memory.content}`)
      .join(' ');
    const clarification = localizedMemText(
      language,
      `I found ${Math.min(3, topMatches.length)} matching memories. ${optionsText} Which one would you like?`,
      `ನನಗೆ ${Math.min(3, topMatches.length)} ಹೊಂದಾಣಿಕೆಯ ನೆನಪುಗಳು ಕಂಡುಬಂದಿವೆ. ${optionsText} ನಿಮಗೆ ಯಾವುದು ಬೇಕು?`,
      `मुझे ${Math.min(3, topMatches.length)} मिलती-जुलती यादें मिली हैं। ${optionsText} आपको इनमें से कौन सी चाहिए?`
    );
    return {
      matches: topMatches,
      answerText: clarification,
      multipleMatches: true,
      clarificationPrompt: clarification,
      usedAi: false,
      isOfflineResult: true,
    };
  }

  if (askAll && topMatches.length > 1) {
    const joined = topMatches
      .slice(0, 5)
      .map((m, i) => `${i + 1}. ${m.memory.title}: ${m.memory.content}`)
      .join(' ');
    return {
      matches: topMatches,
      answerText: `Here is what you saved: ${joined}`,
      multipleMatches: false,
      usedAi: false,
      isOfflineResult: true,
    };
  }

  const best = topMatches[0].memory;
  const prefix =
    dateFilter === 'yesterday'
      ? 'Yesterday, you saved '
      : dateFilter === 'today'
        ? 'Today, you saved '
        : dateFilter === 'last_week'
          ? 'Last week, you saved '
          : '';
  const answerText = prefix
    ? `${prefix}${best.title}. ${best.content}`
    : `${best.title}: ${best.content}`;

  return {
    matches: topMatches,
    answerText,
    multipleMatches: false,
    usedAi: false,
    isOfflineResult: true,
  };
}

async function queueOfflineSyncOp(
  userId: string,
  op: PendingMemorySyncOp
): Promise<void> {
  const existing = await loadPendingMemorySync(userId);
  const filtered = existing.filter((item) => item.memoryId !== op.memoryId);
  await savePendingMemorySync(userId, [...filtered, op]);
}

export async function syncPendingMemoriesWithServer(
  userId: string,
  accessToken?: string | null
): Promise<{
  memories: MemoryNote[];
  syncedOnline: boolean;
  syncedCount: number;
  skippedOlderCount: number;
}> {
  const localNotes = await loadUserMemoriesCache(userId);
  const pendingOps = await loadPendingMemorySync(userId);
  const baseUrl = getApiBaseUrl();

  if (!baseUrl || !isRemoteToken(accessToken)) {
    return {
      memories: localNotes,
      syncedOnline: false,
      syncedCount: 0,
      skippedOlderCount: 0,
    };
  }

  try {
    // 1. Apply queued deletions first
    const deleteOps = pendingOps.filter((op) => op.op === 'delete');
    for (const del of deleteOps) {
      await fetch(`${baseUrl}/api/memory/${del.memoryId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(accessToken),
      });
    }

    // 2. Push queued upserts via conflict-safe /api/memory/sync
    const upsertNotes = pendingOps
      .filter((op) => op.op === 'upsert' && op.note)
      .map((op) => op.note as MemoryNote);

    let syncedCount = deleteOps.length;
    let skippedOlderCount = 0;

    if (upsertNotes.length > 0) {
      const syncRes = await fetch(`${baseUrl}/api/memory/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(accessToken),
        },
        body: JSON.stringify({
          memories: upsertNotes.map((n) => ({
            memory_id: n.memoryId,
            title: n.title,
            content: n.content,
            category: n.category,
            keywords: n.keywords,
            is_important: n.isImportant,
            language: n.language,
            created_at: n.createdAt,
            updated_at: n.updatedAt,
          })),
        }),
      });
      if (syncRes.ok) {
        const data = (await syncRes.json()) as {
          memories: BackendMemoryOut[];
          synced_count: number;
          skipped_older_count: number;
        };
        const mapped = data.memories.map(mapMemoryFromBackend);
        await saveUserMemoriesCache(userId, mapped);
        await savePendingMemorySync(userId, []);
        return {
          memories: mapped,
          syncedOnline: true,
          syncedCount: syncedCount + data.synced_count,
          skippedOlderCount: data.skipped_older_count,
        };
      }
    }

    // 3. Refresh list from server if only deletes or nothing queued
    const listRes = await fetch(`${baseUrl}/api/memory/list?limit=200`, {
      headers: buildAuthHeaders(accessToken),
    });
    if (listRes.ok) {
      const items = ((await listRes.json()) as BackendMemoryOut[]).map(
        mapMemoryFromBackend
      );
      await saveUserMemoriesCache(userId, items);
      await savePendingMemorySync(userId, []);
      return {
        memories: items,
        syncedOnline: true,
        syncedCount,
        skippedOlderCount,
      };
    }
  } catch {
    // Keep offline cache & pending queue intact
  }

  return {
    memories: localNotes,
    syncedOnline: false,
    syncedCount: 0,
    skippedOlderCount: 0,
  };
}

export async function fetchUserMemories(
  userId: string,
  accessToken?: string | null
): Promise<{ memories: MemoryNote[]; isOffline: boolean; pendingSyncCount: number }> {
  const syncResult = await syncPendingMemoriesWithServer(userId, accessToken);
  const pending = await loadPendingMemorySync(userId);
  return {
    memories: [...syncResult.memories].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    ),
    isOffline: !syncResult.syncedOnline,
    pendingSyncCount: pending.length,
  };
}

export async function createUserMemory(
  userId: string,
  input: {
    title: string;
    content: string;
    category: string;
    keywords?: string[];
    isImportant?: boolean;
    language: SupportedLanguage;
  },
  accessToken?: string | null
): Promise<{ note: MemoryNote; allMemories: MemoryNote[]; savedOffline: boolean }> {
  const now = new Date().toISOString();
  const baseUrl = getApiBaseUrl();

  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/memory/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(accessToken),
        },
        body: JSON.stringify({
          title: input.title.trim(),
          content: input.content.trim(),
          category: input.category.trim() || 'General Notes',
          keywords: input.keywords ?? tokenizeText(`${input.title} ${input.content}`),
          is_important: Boolean(input.isImportant),
          language: input.language,
        }),
      });
      if (res.ok) {
        const created = mapMemoryFromBackend((await res.json()) as BackendMemoryOut);
        const existing = await loadUserMemoriesCache(userId);
        const merged = [created, ...existing.filter((m) => m.memoryId !== created.memoryId)];
        await saveUserMemoriesCache(userId, merged);
        return { note: created, allMemories: merged, savedOffline: false };
      }
    } catch {
      // Fall through to offline creation + sync queue
    }
  }

  const localNote: MemoryNote = {
    memoryId: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId,
    title: input.title.trim() || 'Saved memory',
    content: input.content.trim(),
    category: input.category.trim() || 'General Notes',
    keywords: input.keywords ?? tokenizeText(`${input.title} ${input.content}`),
    isImportant: Boolean(input.isImportant),
    language: input.language,
    createdAt: now,
    updatedAt: now,
    pendingSync: isRemoteToken(accessToken),
  };

  const existing = await loadUserMemoriesCache(userId);
  const next = [localNote, ...existing];
  await saveUserMemoriesCache(userId, next);
  if (isRemoteToken(accessToken)) {
    await queueOfflineSyncOp(userId, {
      op: 'upsert',
      memoryId: localNote.memoryId,
      note: localNote,
      queuedAt: now,
    });
  }
  return { note: localNote, allMemories: next, savedOffline: true };
}

export async function updateUserMemory(
  userId: string,
  memoryId: string,
  patch: Partial<Pick<MemoryNote, 'title' | 'content' | 'category' | 'keywords' | 'isImportant' | 'language'>>,
  accessToken?: string | null
): Promise<{ note: MemoryNote | null; allMemories: MemoryNote[]; savedOffline: boolean }> {
  const existing = await loadUserMemoriesCache(userId);
  const target = existing.find((m) => m.memoryId === memoryId);
  if (!target) {
    return { note: null, allMemories: existing, savedOffline: true };
  }

  const now = new Date().toISOString();
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/memory/${memoryId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(accessToken),
        },
        body: JSON.stringify({
          title: patch.title?.trim(),
          content: patch.content?.trim(),
          category: patch.category?.trim(),
          keywords: patch.keywords,
          is_important: patch.isImportant,
          language: patch.language,
          updated_at: now,
        }),
      });
      if (res.ok) {
        const updated = mapMemoryFromBackend((await res.json()) as BackendMemoryOut);
        const merged = [
          updated,
          ...existing.filter((m) => m.memoryId !== memoryId),
        ];
        await saveUserMemoriesCache(userId, merged);
        return { note: updated, allMemories: merged, savedOffline: false };
      }
    } catch {
      // Fall through to offline update
    }
  }

  const nextTitle = patch.title?.trim() ?? target.title;
  const nextContent = patch.content?.trim() ?? target.content;
  const updatedLocal: MemoryNote = {
    ...target,
    title: nextTitle,
    content: nextContent,
    category: patch.category?.trim() ?? target.category,
    keywords: patch.keywords ?? tokenizeText(`${nextTitle} ${nextContent}`),
    isImportant: patch.isImportant ?? target.isImportant,
    language: patch.language ?? target.language,
    updatedAt: now,
    pendingSync: isRemoteToken(accessToken),
  };

  const nextList = [
    updatedLocal,
    ...existing.filter((m) => m.memoryId !== memoryId),
  ];
  await saveUserMemoriesCache(userId, nextList);
  if (isRemoteToken(accessToken)) {
    await queueOfflineSyncOp(userId, {
      op: 'upsert',
      memoryId,
      note: updatedLocal,
      queuedAt: now,
    });
  }
  return { note: updatedLocal, allMemories: nextList, savedOffline: true };
}

export async function deleteUserMemory(
  userId: string,
  memoryId: string,
  accessToken?: string | null
): Promise<{ deleted: boolean; allMemories: MemoryNote[]; deletedOffline: boolean }> {
  const existing = await loadUserMemoriesCache(userId);
  const next = existing.filter((m) => m.memoryId !== memoryId);
  await saveUserMemoriesCache(userId, next);

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/memory/${memoryId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(accessToken),
      });
      if (res.ok || res.status === 404) {
        return { deleted: true, allMemories: next, deletedOffline: false };
      }
    } catch {
      // Queue offline delete
    }
  }

  if (isRemoteToken(accessToken)) {
    await queueOfflineSyncOp(userId, {
      op: 'delete',
      memoryId,
      queuedAt: new Date().toISOString(),
    });
  }
  return { deleted: true, allMemories: next, deletedOffline: true };
}

export async function deleteMemoriesByDateRange(
  userId: string,
  dateFilter: MemoryDateFilter,
  accessToken?: string | null
): Promise<{ deletedCount: number; allMemories: MemoryNote[] }> {
  const existing = await loadUserMemoriesCache(userId);
  const toDelete = existing.filter((m) => matchesMemoryDateFilter(m, dateFilter));
  const remaining = existing.filter((m) => !matchesMemoryDateFilter(m, dateFilter));
  await saveUserMemoriesCache(userId, remaining);

  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/memory/delete-by-filter`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(accessToken),
        },
        body: JSON.stringify({ date_filter: dateFilter }),
      });
      if (res.ok) {
        const data = (await res.json()) as { deleted_count: number };
        return { deletedCount: data.deleted_count, allMemories: remaining };
      }
    } catch {
      for (const item of toDelete) {
        await queueOfflineSyncOp(userId, {
          op: 'delete',
          memoryId: item.memoryId,
          queuedAt: new Date().toISOString(),
        });
      }
    }
  }
  return { deletedCount: toDelete.length, allMemories: remaining };
}

export async function searchUserMemories(
  userId: string,
  query: string,
  options: {
    category?: string;
    dateFilter?: MemoryDateFilter;
    importantOnly?: boolean;
    language?: SupportedLanguage;
    limit?: number;
  },
  accessToken?: string | null
): Promise<MemorySearchResult> {
  const baseUrl = getApiBaseUrl();
  if (baseUrl && isRemoteToken(accessToken)) {
    try {
      const res = await fetch(`${baseUrl}/api/memory/search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(accessToken),
        },
        body: JSON.stringify({
          query,
          category: options.category,
          date_filter: options.dateFilter ?? 'all',
          important_only: Boolean(options.importantOnly),
          language: options.language ?? 'en',
          limit: options.limit ?? 10,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as BackendSearchOut;
        return {
          matches: data.matches.map((m) => ({
            memory: mapMemoryFromBackend(m.memory),
            score: m.score,
          })),
          answerText: data.answer_text,
          multipleMatches: data.multiple_matches,
          clarificationPrompt: data.clarification_prompt ?? undefined,
          usedAi: data.used_ai,
          isOfflineResult: false,
        };
      }
    } catch {
      // Fall back seamlessly to local cached search
    }
  }

  const cached = await loadUserMemoriesCache(userId);
  return searchMemoriesLocally(cached, query, options);
}
