import { FontScaleOption, SpeechRateOption, SupportedLanguage, ThemeMode } from './accessibility';
import { ContactMatch } from './emergency';
import { MemoryNote } from './memory';

export type VoicePermissionStatus =
  | 'unknown'
  | 'granted'
  | 'denied'
  | 'blocked';

export type VoiceEngineMode =
  | 'native'
  | 'web-speech'
  | 'unavailable-expo-go'
  | 'unavailable-browser';

export type VoiceAssistantState =
  | 'idle'
  | 'requesting-permission'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'awaiting-confirmation'
  | 'error';

export type VoiceRouteTarget =
  | '/onboarding'
  | '/login'
  | '/register'
  | '/dashboard'
  | '/voice-assistant'
  | '/accessibility-settings'
  | '/vision'
  | '/navigation'
  | '/smart-memory'
  | '/emergency-sos'
  | '/document-reader'
  | '/work-assistant'
  | '/conversation-history'
  | '/profile';

export type ScreenId =
  | 'onboarding'
  | 'login'
  | 'register'
  | 'dashboard'
  | 'voice-assistant'
  | 'accessibility-settings'
  | 'vision'
  | 'navigation'
  | 'smart-memory'
  | 'emergency-sos'
  | 'document-reader'
  | 'work-assistant'
  | 'conversation-history'
  | 'profile';

export type VoiceIntentType =
  | 'go_home'
  | 'go_back'
  | 'open_dashboard'
  | 'open_voice_assistant'
  | 'open_settings'
  | 'onboarding_next'
  | 'onboarding_prev'
  | 'onboarding_skip'
  | 'auth_guest_demo'
  | 'open_register'
  | 'open_login'
  | 'open_vision_info'
  | 'open_vision'
  | 'vision_start_camera'
  | 'vision_capture'
  | 'vision_flip_camera'
  | 'vision_close_camera'
  | 'vision_read_text'
  | 'vision_identify_object'
  | 'vision_analyze'
  | 'vision_read_description'
  | 'open_document_info'
  | 'open_document'
  | 'document_upload'
  | 'document_read'
  | 'document_next_page'
  | 'document_prev_page'
  | 'document_jump_page'
  | 'document_pause'
  | 'document_resume'
  | 'document_repeat_paragraph'
  | 'document_next_paragraph'
  | 'document_prev_paragraph'
  | 'document_read_headings'
  | 'document_read_tables'
  | 'document_info'
  | 'document_summarize'
  | 'document_ask'
  | 'document_delete'
  | 'open_work_info'
  | 'open_work'
  | 'work_create_resume'
  | 'work_draft_email'
  | 'work_send_email'
  | 'work_show_tasks'
  | 'work_create_task'
  | 'work_set_field'
  | 'work_read_draft'
  | 'open_history'
  | 'open_profile'
  | 'create_task'
  | 'follow_up_repeat'
  | 'follow_up_open'
  | 'change_language'
  | 'set_theme_mode'
  | 'toggle_high_contrast'
  | 'change_font_size'
  | 'change_speech_rate'
  | 'change_speech_volume'
  | 'test_speech'
  | 'call_contact'
  | 'redial_last'
  | 'call_select_option'
  | 'open_emergency_sos'
  | 'emergency_sos'
  | 'emergency_stop_sharing'
  | 'emergency_test_alert'
  | 'toggle_continuous_listening'
  | 'toggle_wake_word'
  | 'explain_current_screen'
  | 'confirm_action'
  | 'cancel_action'
  | 'open_navigation'
  | 'nav_find_place'
  | 'nav_repeat_nearby'
  | 'nav_select_option'
  | 'nav_repeat_instruction'
  | 'nav_pause'
  | 'nav_resume'
  | 'nav_stop'
  | 'nav_where_am_i'
  | 'nav_how_far'
  | 'nav_simulate_step'
  | 'open_smart_memory'
  | 'memory_save'
  | 'memory_recall'
  | 'memory_list_recent'
  | 'memory_read_latest'
  | 'memory_update'
  | 'memory_delete'
  | 'memory_delete_range'
  | 'memory_select_option'
  | 'logout'
  | 'tell_time_date'
  | 'help'
  | 'stop_speaking'
  | 'general_query';

export type VoiceAction =
  | { type: 'navigate'; route: VoiceRouteTarget }
  | { type: 'go_back' }
  | { type: 'onboarding_next' }
  | { type: 'onboarding_prev' }
  | { type: 'onboarding_skip' }
  | { type: 'auth_guest_demo' }
  | { type: 'nav_find_place'; query: string }
  | { type: 'nav_repeat_nearby' }
  | { type: 'nav_select_option'; optionIndex: number }
  | { type: 'nav_repeat_instruction' }
  | { type: 'nav_pause' }
  | { type: 'nav_resume' }
  | { type: 'nav_stop' }
  | { type: 'nav_where_am_i' }
  | { type: 'nav_how_far' }
  | { type: 'nav_simulate_step' }
  | { type: 'set_language'; language: SupportedLanguage }
  | { type: 'set_theme_mode'; themeMode: ThemeMode }
  | { type: 'set_high_contrast'; enabled: boolean }
  | { type: 'set_font_scale'; fontScale: FontScaleOption }
  | { type: 'set_speech_rate'; speechRate: SpeechRateOption }
  | { type: 'set_speech_volume'; volume: number }
  | { type: 'test_speech' }
  | { type: 'call_contact'; query: string }
  | { type: 'redial_last' }
  | { type: 'call_select_option'; optionIndex?: number; queryText?: string }
  | { type: 'emergency_sos' }
  | { type: 'emergency_stop_sharing' }
  | { type: 'emergency_test_alert' }
  | { type: 'set_continuous_listening'; enabled: boolean }
  | { type: 'set_wake_word'; enabled: boolean }
  | { type: 'create_task'; title: string }
  | { type: 'vision_start_camera' }
  | { type: 'vision_capture' }
  | { type: 'vision_flip_camera' }
  | { type: 'vision_close_camera' }
  | { type: 'vision_read_text' }
  | { type: 'vision_identify_object' }
  | { type: 'vision_analyze' }
  | { type: 'vision_read_description' }
  | { type: 'document_upload' }
  | { type: 'document_read' }
  | { type: 'document_next_page' }
  | { type: 'document_prev_page' }
  | { type: 'document_jump_page'; pageNumber: number }
  | { type: 'document_pause' }
  | { type: 'document_resume' }
  | { type: 'document_repeat_paragraph' }
  | { type: 'document_next_paragraph' }
  | { type: 'document_prev_paragraph' }
  | { type: 'document_read_headings' }
  | { type: 'document_read_tables' }
  | { type: 'document_info' }
  | { type: 'document_summarize' }
  | { type: 'document_ask'; question?: string }
  | { type: 'document_delete' }
  | { type: 'work_create_resume' }
  | { type: 'work_draft_email' }
  | { type: 'work_send_email' }
  | { type: 'work_show_tasks' }
  | { type: 'work_set_field'; field: string; value: string }
  | { type: 'work_read_draft'; draftType?: 'email' | 'resume' }
  | { type: 'explain_current_screen' }
  | { type: 'confirm_action' }
  | { type: 'cancel_action' }
  | { type: 'memory_save'; utterance: string }
  | { type: 'memory_recall'; query: string }
  | { type: 'memory_list_recent'; category?: string }
  | { type: 'memory_read_latest' }
  | { type: 'memory_update'; targetQuery: string; utterance: string }
  | { type: 'memory_delete'; targetQuery: string }
  | { type: 'memory_delete_range'; dateFilter: 'today' | 'yesterday' | 'last_week' | 'last_month' }
  | { type: 'memory_select_option'; optionIndex: number }
  | { type: 'logout' }
  | { type: 'repeat_last' }
  | { type: 'stop_speaking' };

export interface VoiceConversationContext {
  lastIntent?: VoiceIntentType;
  lastSuggestedRoute?: VoiceRouteTarget;
  lastAssistantResponse?: string;
  lastHighContrastChange?: boolean;
  currentScreen?: ScreenId;
  hasPendingConfirmation?: boolean;
  pendingCallMatches?: ContactMatch[];
  pendingMemoryMatches?: MemoryNote[];
  pendingMemoryOperation?: 'read' | 'update' | 'delete';
}

export interface VoiceCommandResult {
  intent: VoiceIntentType;
  responseText: string;
  action?: VoiceAction;
  suggestedRoute?: VoiceRouteTarget;
  params?: Record<string, unknown>;
  requiresConfirmation?: boolean;
  confidence?: number;
}

export interface VoiceTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: SupportedLanguage;
  timestamp: string;
  intent?: VoiceIntentType;
}

export interface ActionExecutionOutcome {
  success: boolean;
  spokenMessage: string;
  alreadySpoken?: boolean;
  errorCode?:
    | 'missing_document'
    | 'missing_image'
    | 'missing_email_draft'
    | 'permission_denied'
    | 'network_error'
    | 'ai_unavailable'
    | 'action_failed';
}

export interface ScreenActionHandlers {
  describeScreen?: () => string;
  onboardingNext?: () => Promise<ActionExecutionOutcome>;
  onboardingPrev?: () => Promise<ActionExecutionOutcome>;
  onboardingSkip?: () => Promise<ActionExecutionOutcome>;
  loginGuestDemo?: () => Promise<ActionExecutionOutcome>;
  startCamera?: () => Promise<ActionExecutionOutcome>;
  capturePhoto?: () => Promise<ActionExecutionOutcome>;
  flipCamera?: () => Promise<ActionExecutionOutcome>;
  closeCamera?: () => Promise<ActionExecutionOutcome>;
  readTextVision?: () => Promise<ActionExecutionOutcome>;
  identifyObjectVision?: () => Promise<ActionExecutionOutcome>;
  analyzeImage?: () => Promise<ActionExecutionOutcome>;
  readVisionDescription?: () => Promise<ActionExecutionOutcome>;
  uploadDocument?: () => Promise<ActionExecutionOutcome>;
  readDocument?: () => Promise<ActionExecutionOutcome>;
  nextPage?: () => Promise<ActionExecutionOutcome>;
  prevPage?: () => Promise<ActionExecutionOutcome>;
  jumpToPage?: (pageNumber: number) => Promise<ActionExecutionOutcome>;
  pauseDocument?: () => Promise<ActionExecutionOutcome>;
  resumeDocument?: () => Promise<ActionExecutionOutcome>;
  repeatParagraph?: () => Promise<ActionExecutionOutcome>;
  nextParagraph?: () => Promise<ActionExecutionOutcome>;
  prevParagraph?: () => Promise<ActionExecutionOutcome>;
  readHeadings?: () => Promise<ActionExecutionOutcome>;
  readTables?: () => Promise<ActionExecutionOutcome>;
  getDocumentInfo?: () => Promise<ActionExecutionOutcome>;
  summarizeDocument?: () => Promise<ActionExecutionOutcome>;
  askDocument?: (question?: string) => Promise<ActionExecutionOutcome>;
  deleteDocument?: () => Promise<ActionExecutionOutcome>;
  hasActiveDocument?: () => boolean;
  showTasks?: () => Promise<ActionExecutionOutcome>;
  createTask?: (title: string) => Promise<ActionExecutionOutcome>;
  createResume?: () => Promise<ActionExecutionOutcome>;
  draftEmail?: () => Promise<ActionExecutionOutcome>;
  sendEmail?: () => Promise<ActionExecutionOutcome>;
  setWorkField?: (field: string, value: string) => Promise<ActionExecutionOutcome>;
  readWorkDraft?: (draftType?: 'email' | 'resume') => Promise<ActionExecutionOutcome>;
  hasEmailDraft?: () => boolean;
  navFindPlace?: (query?: string) => Promise<ActionExecutionOutcome>;
  navRepeatNearby?: () => Promise<ActionExecutionOutcome>;
  navSelectOption?: (optionIndex: number) => Promise<ActionExecutionOutcome>;
  navConfirmStart?: () => Promise<ActionExecutionOutcome>;
  navCancelStart?: () => Promise<ActionExecutionOutcome>;
  navHasPendingStart?: () => boolean;
  navRepeatInstruction?: () => Promise<ActionExecutionOutcome>;
  navPause?: () => Promise<ActionExecutionOutcome>;
  navResume?: () => Promise<ActionExecutionOutcome>;
  navStop?: () => Promise<ActionExecutionOutcome>;
  navHasActiveRoute?: () => boolean;
  navWhereAmI?: () => Promise<ActionExecutionOutcome>;
  navHowFar?: () => Promise<ActionExecutionOutcome>;
  navSimulateStep?: () => Promise<ActionExecutionOutcome>;
  triggerEmergencySos?: () => Promise<ActionExecutionOutcome>;
  stopEmergencySharing?: () => Promise<ActionExecutionOutcome>;
  testEmergencyAlert?: () => Promise<ActionExecutionOutcome>;
  logout?: () => Promise<ActionExecutionOutcome>;
}

export interface PendingVoiceConfirmation {
  intent: VoiceIntentType;
  promptMessage: string;
  confirm: () => Promise<ActionExecutionOutcome>;
  cancelMessage: string;
}
