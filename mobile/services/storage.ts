import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AccessibilitySettings,
  AuthSession,
  ConversationRecord,
  WorkTask,
} from '@/types';

const STORAGE_KEYS = {
  ACCESSIBILITY_SETTINGS: '@visionmate/accessibility_settings_v1',
  ONBOARDING_COMPLETED: '@visionmate/onboarding_completed_v1',
  AUTH_SESSION: '@visionmate/auth_session_v1',
  REGISTERED_USERS: '@visionmate/local_users_v1',
  WORK_TASKS: '@visionmate/work_tasks_v1',
  CONVERSATION_HISTORY: '@visionmate/conversation_history_v1',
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

export { STORAGE_KEYS };
