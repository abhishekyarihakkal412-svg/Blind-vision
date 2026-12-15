import { DEFAULT_ACCESSIBILITY_SETTINGS } from '@/constants';
import {
  MemoryNote,
  VoiceConversationContext,
} from '@/types';
import { extractMemoryLocally, searchMemoriesLocally } from '@/services/memoryService';
import { handleVoiceCommand } from '@/services/voiceCommandHandler';
import { processVoiceCommand } from '@/services/voiceCommandProcessor';

const TEST_SETTINGS = { ...DEFAULT_ACCESSIBILITY_SETTINGS };

function createMemoryStore(initial: MemoryNote[] = []) {
  let store = [...initial];
  let seq = initial.length + 1;

  return {
    getAll: () => store,
    deps: {
      navigate: jest.fn(),
      goBack: jest.fn(),
      canGoBack: () => true,
      updateSettings: jest.fn(),
      createWorkTask: jest.fn(async () => {}),
      logout: jest.fn(async () => {}),
      memoryExtract: async (utterance: string) => extractMemoryLocally(utterance),
      memorySave: async (input: {
        title: string;
        content: string;
        category: string;
        keywords?: string[];
        isImportant?: boolean;
      }) => {
        const now = new Date().toISOString();
        const note: MemoryNote = {
          memoryId: `mem_${seq++}`,
          userId: 'user_1',
          title: input.title,
          content: input.content,
          category: input.category,
          keywords: input.keywords ?? [],
          language: 'en',
          createdAt: now,
          updatedAt: now,
          isImportant: Boolean(input.isImportant),
        };
        store = [note, ...store];
        return note;
      },
      memoryRecall: async (query: string, options?: any) =>
        searchMemoriesLocally(store, query, options),
      memoryEdit: async (
        memoryId: string,
        patch: Partial<{ title: string; content: string; category: string; isImportant: boolean }>
      ) => {
        const idx = store.findIndex((m) => m.memoryId === memoryId);
        if (idx < 0) return null;
        store[idx] = {
          ...store[idx],
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        return store[idx];
      },
      memoryRemove: async (memoryId: string) => {
        store = store.filter((m) => m.memoryId !== memoryId);
      },
      memoryRemoveByDate: async () => 0,
      memoryList: () => store,
    },
  };
}

describe('VisionMate Smart Memory Workflows (Tests 1-7)', () => {
  it('TEST 1: saves Rahul phone number after voice confirmation and retrieves it via natural question', async () => {
    const { deps } = createMemoryStore();
    const baseContext: VoiceConversationContext = { currentScreen: 'dashboard' };

    const saveStep = await handleVoiceCommand({
      rawText: "Remember Rahul's phone number is 9876543210.",
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: baseContext,
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(saveStep.intent).toBe('memory_save');
    expect(saveStep.pendingConfirmation).not.toBeNull();

    const confirmStep = await handleVoiceCommand({
      rawText: 'Yes',
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: { ...baseContext, hasPendingConfirmation: true },
      pendingConfirmation: saveStep.pendingConfirmation,
      history: [],
      deps,
    });
    expect(confirmStep.spokenText.toLowerCase()).toContain('saved successfully');

    const recallStep = await handleVoiceCommand({
      rawText: "What is Rahul's phone number?",
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: baseContext,
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(recallStep.intent).toBe('memory_recall');
    expect(recallStep.spokenText).toContain('9876543210');
  });

  it('TEST 2: retrieves an address saved yesterday', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { deps } = createMemoryStore([
      {
        memoryId: 'mem_addr',
        userId: 'user_1',
        title: 'College Address',
        content: 'BVB College, Vidyanagar, Hubballi',
        category: 'Addresses and Locations',
        keywords: ['college', 'address', 'hubballi'],
        language: 'en',
        createdAt: yesterday,
        updatedAt: yesterday,
        isImportant: false,
      },
    ]);

    const res = await handleVoiceCommand({
      rawText: 'What address did I save yesterday?',
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: { currentScreen: 'dashboard' },
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(res.intent).toBe('memory_recall');
    expect(res.spokenText).toContain('Vidyanagar');
  });

  it('TEST 3: retrieves assignment deadline saved earlier', async () => {
    const now = new Date().toISOString();
    const { deps } = createMemoryStore([
      {
        memoryId: 'mem_assign',
        userId: 'user_1',
        title: 'Assignment Deadline',
        content: 'My assignment is due on Friday.',
        category: 'Education and Study Notes',
        keywords: ['assignment', 'deadline', 'friday'],
        language: 'en',
        createdAt: now,
        updatedAt: now,
        isImportant: true,
      },
    ]);

    const res = await handleVoiceCommand({
      rawText: 'What was the assignment deadline I told you?',
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: { currentScreen: 'dashboard' },
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(res.spokenText).toContain('Friday');
  });

  it('TEST 4: explains honestly when no matching memory exists', async () => {
    const { deps } = createMemoryStore([]);
    const res = await handleVoiceCommand({
      rawText: 'What is my locker combination I saved?',
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: { currentScreen: 'dashboard' },
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(res.spokenText).toBe("I couldn't find that information in your saved memories.");
  });

  it('TEST 5: asks for clarification when multiple notes match and supports option selection', async () => {
    const now = new Date().toISOString();
    const { deps } = createMemoryStore([
      {
        memoryId: 'm1',
        userId: 'user_1',
        title: 'Hospital Visit A',
        content: 'City Hospital checkup at 10 AM',
        category: 'Tasks and Reminders',
        keywords: ['hospital', 'checkup'],
        language: 'en',
        createdAt: now,
        updatedAt: now,
        isImportant: false,
      },
      {
        memoryId: 'm2',
        userId: 'user_1',
        title: 'Hospital Visit B',
        content: 'Dental Hospital checkup at 4 PM',
        category: 'Tasks and Reminders',
        keywords: ['hospital', 'checkup'],
        language: 'en',
        createdAt: now,
        updatedAt: now,
        isImportant: false,
      },
    ]);

    const first = await handleVoiceCommand({
      rawText: 'Find the note about hospital checkup',
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: { currentScreen: 'dashboard' },
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(first.pendingMemoryMatches?.length).toBeGreaterThanOrEqual(2);

    const pick = await handleVoiceCommand({
      rawText: 'option 2',
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: {
        currentScreen: 'dashboard',
        pendingMemoryMatches: first.pendingMemoryMatches ?? undefined,
        pendingMemoryOperation: first.pendingMemoryOperation ?? undefined,
      },
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(pick.spokenText).toContain('Dental Hospital checkup');
  });

  it('TEST 6: reads existing phone number and asks confirmation before updating', async () => {
    const now = new Date().toISOString();
    const { deps, getAll } = createMemoryStore([
      {
        memoryId: 'm_rahul',
        userId: 'user_1',
        title: 'Rahul Phone Number',
        content: '9876543210',
        category: 'Contacts and Phone Numbers',
        keywords: ['rahul', 'phone', 'number'],
        language: 'en',
        createdAt: now,
        updatedAt: now,
        isImportant: false,
      },
    ]);

    const upd = await handleVoiceCommand({
      rawText: "Update Rahul's phone number to 9123456789",
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: { currentScreen: 'dashboard' },
      pendingConfirmation: null,
      history: [],
      deps,
    });
    expect(upd.intent).toBe('memory_update');
    expect(upd.spokenText).toContain('9876543210');
    expect(upd.pendingConfirmation).not.toBeNull();

    const confirmed = await handleVoiceCommand({
      rawText: 'Yes',
      currentScreen: 'dashboard',
      settings: TEST_SETTINGS,
      context: { currentScreen: 'dashboard', hasPendingConfirmation: true },
      pendingConfirmation: upd.pendingConfirmation,
      history: [],
      deps,
    });
    expect(confirmed.spokenText.toLowerCase()).toContain('updated');
    expect(getAll()[0].content).toBe('9123456789');
  });

  it('TEST 7: offline local search retrieves cached notes & multilingual intents parse cleanly', () => {
    const now = new Date().toISOString();
    const cached: MemoryNote[] = [
      {
        memoryId: 'offline_1',
        userId: 'user_1',
        title: 'Home WiFi Password',
        content: 'WiFi code is Vision2026',
        category: 'Important Documents',
        keywords: ['wifi', 'password'],
        language: 'en',
        createdAt: now,
        updatedAt: now,
        isImportant: true,
      },
    ];
    const offlineResult = searchMemoriesLocally(cached, 'What important information did I save today?');
    expect(offlineResult.matches.length).toBe(1);
    expect(offlineResult.answerText).toContain('Vision2026');

    const knOpen = processVoiceCommand('ಸ್ಮಾರ್ಟ್ ಮೆಮೊರಿ ತೆರೆಯಿರಿ', 'kn', 1);
    expect(knOpen.intent).toBe('open_smart_memory');

    const hiOpen = processVoiceCommand('स्मार्ट मेमोरी खोलो', 'hi', 1);
    expect(hiOpen.intent).toBe('open_smart_memory');
  });
});
