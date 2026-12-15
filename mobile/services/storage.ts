import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AccessibilitySettings,
  AuthSession,
  ConversationRecord,
  EmergencyContact,
  EmergencyPreferences,
  LastDialedContact,
  MemoryNote,
  PendingMemorySyncOp,
  SosSession,
  WorkTask,
} from '@/types';

const STORAGE_KEYS = {
  ACCESSIBILITY_SETTINGS: '@visionmate/accessibility_settings_v1',
  ONBOARDING_COMPLETED: '@visionmate/onboarding_completed_v1',
  AUTH_SESSION: '@visionmate/auth_session_v1',
  REGISTERED_USERS: '@visionmate/local_users_v1',
  WORK_TASKS: '@visionmate/work_tasks_v1',
  CONVERSATION_HISTORY: '@visionmate/conversation_history_v1',
  NAV_DISCLAIMER_SPOKEN: '@visionmate/nav_disclaimer_spoken_v1',
  LAST_DIALED_CONTACT: '@visionmate/last_dialed_contact_v1',
  EMERGENCY_CONTACTS: '@visionmate/emergency_contacts_v1',
  EMERGENCY_PREFERENCES: '@visionmate/emergency_preferences_v1',
  ACTIVE_SOS_SESSION: '@visionmate/active_sos_session_v1',
  SMART_MEMORIES_PREFIX: '@visionmate/smart_memories_v1:',
  SMART_MEMORY_SYNC_PREFIX: '@visionmate/smart_memory_sync_v1:',
} as const;

export async function loadAccessibilitySettings(): Promise<Partial<AccessibilitySettings> | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.ACCESSIBILITY_SETTINGS);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<AccessibilitySettings>;
  } catch {
    return null;
  }
}

export async function saveAccessibilitySettings(
  settings: AccessibilitySettings
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.ACCESSIBILITY_SETTINGS,
    JSON.stringify(settings)
  );
}

export async function loadOnboardingCompleted(): Promise<boolean> {
  try {
    const value = await AsyncStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED);
    return value === 'true';
  } catch {
    return false;
  }
}

export async function saveOnboardingCompleted(completed: boolean): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.ONBOARDING_COMPLETED,
    completed ? 'true' : 'false'
  );
}

export async function loadAuthSession(): Promise<AuthSession | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export async function saveAuthSession(session: AuthSession): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.AUTH_SESSION, JSON.stringify(session));
}

export async function clearAuthSession(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
}

export async function loadWorkTasks(): Promise<WorkTask[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.WORK_TASKS);
    if (!raw) return [];
    return JSON.parse(raw) as WorkTask[];
  } catch {
    return [];
  }
}

export async function saveWorkTasks(tasks: WorkTask[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.WORK_TASKS, JSON.stringify(tasks));
}

export async function loadConversationHistory(): Promise<ConversationRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CONVERSATION_HISTORY);
    if (!raw) return [];
    return JSON.parse(raw) as ConversationRecord[];
  } catch {
    return [];
  }
}

export async function saveConversationHistory(
  records: ConversationRecord[]
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.CONVERSATION_HISTORY,
    JSON.stringify(records)
  );
}

export async function loadNavDisclaimerSpoken(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(STORAGE_KEYS.NAV_DISCLAIMER_SPOKEN)) === 'true';
  } catch {
    return false;
  }
}

export async function saveNavDisclaimerSpoken(spoken: boolean): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.NAV_DISCLAIMER_SPOKEN,
    spoken ? 'true' : 'false'
  );
}

export async function loadLastDialedContact(): Promise<LastDialedContact | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.LAST_DIALED_CONTACT);
    if (!raw) return null;
    return JSON.parse(raw) as LastDialedContact;
  } catch {
    return null;
  }
}

export async function saveLastDialedContact(
  contact: LastDialedContact
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.LAST_DIALED_CONTACT,
    JSON.stringify(contact)
  );
}

export async function loadEmergencyContacts(): Promise<EmergencyContact[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.EMERGENCY_CONTACTS);
    if (!raw) return [];
    return JSON.parse(raw) as EmergencyContact[];
  } catch {
    return [];
  }
}

export async function saveEmergencyContacts(
  contacts: EmergencyContact[]
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.EMERGENCY_CONTACTS,
    JSON.stringify(contacts)
  );
}

export async function loadEmergencyPreferences(): Promise<EmergencyPreferences | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.EMERGENCY_PREFERENCES);
    if (!raw) return null;
    return JSON.parse(raw) as EmergencyPreferences;
  } catch {
    return null;
  }
}

export async function saveEmergencyPreferences(
  prefs: EmergencyPreferences
): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.EMERGENCY_PREFERENCES,
    JSON.stringify(prefs)
  );
}

export async function loadActiveSosSession(): Promise<SosSession | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_SOS_SESSION);
    if (!raw) return null;
    return JSON.parse(raw) as SosSession;
  } catch {
    return null;
  }
}

export async function saveActiveSosSession(session: SosSession): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.ACTIVE_SOS_SESSION,
    JSON.stringify(session)
  );
}

export async function clearActiveSosSession(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_SOS_SESSION);
}

export async function loadUserMemoriesCache(userId: string): Promise<MemoryNote[]> {
  try {
    const raw = await AsyncStorage.getItem(
      `${STORAGE_KEYS.SMART_MEMORIES_PREFIX}${userId || 'guest_local'}`
    );
    if (!raw) return [];
    return JSON.parse(raw) as MemoryNote[];
  } catch {
    return [];
  }
}

export async function saveUserMemoriesCache(
  userId: string,
  memories: MemoryNote[]
): Promise<void> {
  await AsyncStorage.setItem(
    `${STORAGE_KEYS.SMART_MEMORIES_PREFIX}${userId || 'guest_local'}`,
    JSON.stringify(memories)
  );
}

export async function loadPendingMemorySync(
  userId: string
): Promise<PendingMemorySyncOp[]> {
  try {
    const raw = await AsyncStorage.getItem(
      `${STORAGE_KEYS.SMART_MEMORY_SYNC_PREFIX}${userId || 'guest_local'}`
    );
    if (!raw) return [];
    return JSON.parse(raw) as PendingMemorySyncOp[];
  } catch {
    return [];
  }
}

export async function savePendingMemorySync(
  userId: string,
  ops: PendingMemorySyncOp[]
): Promise<void> {
  await AsyncStorage.setItem(
    `${STORAGE_KEYS.SMART_MEMORY_SYNC_PREFIX}${userId || 'guest_local'}`,
    JSON.stringify(ops)
  );
}

export { STORAGE_KEYS };
