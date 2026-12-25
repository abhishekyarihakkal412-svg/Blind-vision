import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, AppState, Linking, Platform } from 'react-native';
import { router, usePathname } from 'expo-router';
import {
  ActiveVoiceSession,
  checkMicrophonePermission,
  createWorkTask,
  defaultScreenActionRegistry,
  detectVoiceEngine,
  handleVoiceCommand,
  parseRemoteVoiceCommand,
  parseWakeWordUtterance,
  processVoiceCommand,
  recordConversationTurn,
  requestMicrophonePermission,
  safeCheckCanGoBack,
  safeGoBack,
  safeNavigateTo,
  sendAssistantChat,
  speakText,
  startSpeechRecognitionSession,
  stopSpeech,
  subscribeSpeechPlayback,
  subscribeVolumeShortcuts,
  syncNavigationPathname,
  syncVolumeShortcutConfig,
} from '@/services';
import {
  ActionExecutionOutcome,
  PendingVoiceConfirmation,
  ScreenActionHandlers,
  ScreenId,
  SpeechRateOption,
  SupportedLanguage,
  VoiceAssistantState,
  VoiceConversationContext,
  VoiceEngineMode,
  VoicePermissionStatus,
  VoiceRouteTarget,
  VoiceTurn,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';
import { useEmergency } from './EmergencyContext';
import { useMemory } from './MemoryContext';

export function normalizePathnameToScreenId(
  pathname: string | null | undefined
): ScreenId | undefined {
  if (!pathname) return undefined;
  const clean = pathname.replace(/\/+$/, '') || '/';
  switch (clean) {
    case '/onboarding':
      return 'onboarding';
    case '/login':
      return 'login';
    case '/register':
      return 'register';
    case '/dashboard':
      return 'dashboard';
    case '/voice-assistant':
      return 'voice-assistant';
    case '/vision':
      return 'vision';
    case '/document-reader':
      return 'document-reader';
    case '/work-assistant':
      return 'work-assistant';
    case '/navigation':
      return 'navigation';
    case '/smart-memory':
      return 'smart-memory';
    case '/emergency-sos':
      return 'emergency-sos';
    case '/conversation-history':
      return 'conversation-history';
    case '/profile':
      return 'profile';
    case '/accessibility-settings':
      return 'accessibility-settings';
    default:
      return undefined;
  }
}

export function isGlobalVoiceBarVisibleRoute(
  pathname: string | null | undefined
): boolean {
  const screenId = normalizePathnameToScreenId(pathname);
  return Boolean(screenId && screenId !== 'voice-assistant');
}

interface VoiceCommandContextValue {
  engineMode: VoiceEngineMode;
  permissionStatus: VoicePermissionStatus;
  assistantState: VoiceAssistantState;
  liveTranscript: string;
  errorMessage: string;
  lastSpokenFeedback: string;
  turns: VoiceTurn[];
  currentScreen?: ScreenId;
  continuousListening: boolean;
  awaitingWakeCommand: boolean;
  setContinuousListening: (enabled: boolean) => void;
  toggleContinuousListening: () => void;
  pendingConfirmation: PendingVoiceConfirmation | null;
  confirmPendingAction: () => Promise<void>;
  cancelPendingAction: () => void;
  startListening: (fromContinuousLoop?: boolean) => Promise<void>;
  stopListening: () => void;
  stopAudio: () => void;
  submitCommandText: (
    rawText: string,
    options?: { fromContinuousLoop?: boolean }
  ) => Promise<void>;
  describeCurrentScreen: () => void;
  openDeviceSettings: () => void;
  clearTurns: () => void;
  speakResponse: (
    text: string,
    languageOverride?: SupportedLanguage,
    onSpeechFinished?: () => void,
    rateOverride?: SpeechRateOption
  ) => void;
  registerScreenActions: (
    screenId: ScreenId,
    handlers: ScreenActionHandlers
  ) => () => void;
}

const VoiceCommandContext = createContext<VoiceCommandContextValue | null>(
  null
);

export function VoiceCommandProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { settings, updateSettings, triggerHaptic, announce } =
    useAccessibility();
  const { session, logout } = useAuth();
  const {
    triggerEmergencySos,
    stopEmergencySharing,
    runTestAlert,
    startEmergencyCountdown,
    cancelEmergencyCountdown,
    isCountdownActive,
  } = useEmergency();
  const isCountdownActiveRef = useRef(isCountdownActive);
  isCountdownActiveRef.current = isCountdownActive;
  const {
    memories,
    extractFromVoice,
    saveMemory,
    recallMemories,
    editMemory,
    removeMemory,
    removeMemoriesByDate,
  } = useMemory();
  const memoriesListRef = useRef(memories);
  memoriesListRef.current = memories;
  const pathname = usePathname();
  const currentScreen = normalizePathnameToScreenId(pathname);

  useEffect(() => {
    syncNavigationPathname(pathname);
  }, [pathname]);

  useEffect(() => {
    syncVolumeShortcutConfig({
      aiVisionActive: currentScreen === 'vision',
      volumeUpCaptureEnabled: settings.volumeUpCaptureEnabled ?? true,
      volumeDownRepeatEnabled: settings.volumeDownRepeatEnabled ?? true,
      doubleVolumeUpOpenEnabled: Boolean(settings.doubleVolumeUpOpenEnabled),
    });
  }, [
    currentScreen,
    settings.doubleVolumeUpOpenEnabled,
    settings.volumeDownRepeatEnabled,
    settings.volumeUpCaptureEnabled,
  ]);

  useEffect(() => {
    return subscribeVolumeShortcuts({
      onDoubleVolumeUpOpen: () => {
        announce('VisionMate is opening.', { speak: true, interrupt: true });
      },
    });
  }, [announce]);

  const [engineMode] = useState<VoiceEngineMode>(() => detectVoiceEngine());
  const [permissionStatus, setPermissionStatusState] =
    useState<VoicePermissionStatus>('unknown');
  const permissionStatusRef = useRef<VoicePermissionStatus>('unknown');
  const setPermissionStatus = useCallback((next: VoicePermissionStatus) => {
    permissionStatusRef.current = next;
    setPermissionStatusState(next);
  }, []);
  const [assistantState, setAssistantState] =
    useState<VoiceAssistantState>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [lastSpokenFeedback, setLastSpokenFeedback] = useState('');
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [continuousListening, setContinuousListeningState] = useState(false);
  const [awaitingWakeCommand, setAwaitingWakeCommand] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingVoiceConfirmation | null>(null);

  const activeSessionRef = useRef<ActiveVoiceSession | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const continuousRetryCountRef = useRef(0);
  const lastCommandRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const continuousRef = useRef(false);
  const awaitingWakeCommandRef = useRef(false);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const assistantStateRef = useRef<VoiceAssistantState>('idle');
  const contextRef = useRef<VoiceConversationContext>({});
  const conversationIdRef = useRef<string>(`voice_${Date.now()}`);
  const turnsRef = useRef<VoiceTurn[]>([]);
  turnsRef.current = turns;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const pendingConfirmationRef = useRef<PendingVoiceConfirmation | null>(null);
  pendingConfirmationRef.current = pendingConfirmation;
  const currentScreenRef = useRef<ScreenId | undefined>(currentScreen);
  currentScreenRef.current = currentScreen;
  const accessTokenRef = useRef<string | null | undefined>(session?.accessToken);
  accessTokenRef.current = session?.accessToken;

  const updateAssistantState = useCallback((next: VoiceAssistantState) => {
    assistantStateRef.current = next;
    setAssistantState(next);
  }, []);

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearResumeTimer();
    activeSessionRef.current?.stop();
    activeSessionRef.current = null;
  }, [clearResumeTimer]);

  const setContinuousListening = useCallback(
    (enabled: boolean) => {
      continuousRef.current = enabled;
      setContinuousListeningState(enabled);
      if (!enabled) {
        clearResumeTimer();
        awaitingWakeCommandRef.current = false;
        setAwaitingWakeCommand(false);
        if (assistantStateRef.current === 'listening') {
          activeSessionRef.current?.stop();
          activeSessionRef.current = null;
        }
      }
    },
    [clearResumeTimer]
  );

  // Stop background listening whenever the app goes inactive or backgrounded (Android battery/privacy compliance)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextAppState) => {
      appStateRef.current = nextAppState;
      if (nextAppState !== 'active') {
        clearResumeTimer();
        activeSessionRef.current?.abort();
        activeSessionRef.current = null;
        if (continuousRef.current) {
          continuousRef.current = false;
          setContinuousListeningState(false);
        }
        stopSpeech();
        updateAssistantState('idle');
      }
    });
    return () => {
      sub.remove();
    };
  }, [clearResumeTimer, updateAssistantState]);

  useEffect(() => {
    checkMicrophonePermission().then(setPermissionStatus).catch(() => { });
    return () => {
      clearResumeTimer();
      activeSessionRef.current?.abort();
      activeSessionRef.current = null;
      stopSpeech();
    };
  }, [clearResumeTimer]);

  const startListeningRef = useRef<(fromContinuousLoop?: boolean) => Promise<void>>(
    async () => { }
  );

  const scheduleContinuousResume = useCallback(() => {
    clearResumeTimer();
    if (
      !continuousRef.current ||
      appStateRef.current !== 'active' ||
      assistantStateRef.current === 'listening' ||
      assistantStateRef.current === 'processing'
    ) {
      return;
    }
    resumeTimerRef.current = setTimeout(() => {
      if (continuousRef.current && appStateRef.current === 'active') {
        startListeningRef.current(true).catch(() => { });
      }
    }, 450);
  }, [clearResumeTimer]);

  const speakResponse = useCallback(
    (
      text: string,
      languageOverride?: SupportedLanguage,
      onSpeechFinished?: () => void,
      rateOverride?: SpeechRateOption
    ) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const current = settingsRef.current;
      setLastSpokenFeedback(cleaned);

      const finish = () => {
        updateAssistantState(
          pendingConfirmationRef.current ? 'awaiting-confirmation' : 'idle'
        );
        onSpeechFinished?.();
        scheduleContinuousResume();
      };

      if (!current.voiceFeedbackEnabled) {
        if (typeof AccessibilityInfo.announceForAccessibility === 'function') {
          AccessibilityInfo.announceForAccessibility(cleaned);
        }
        finish();
        return;
      }

      updateAssistantState('speaking');
      speakText(cleaned, {
        language: languageOverride ?? current.language,
        rate: rateOverride ?? current.speechRate,
        volume: current.speechVolume ?? 1,
        interrupt: true,
        onDone: finish,
        onError: finish,
      });
    },
    [scheduleContinuousResume, updateAssistantState]
  );

  const handleDeferredScreenOutcome = useCallback(
    (outcome: ActionExecutionOutcome) => {
      setLastSpokenFeedback(outcome.spokenMessage);
      if (!outcome.success && outcome.errorCode) {
        setErrorMessage(outcome.spokenMessage);
        triggerHaptic('error');
      } else {
        triggerHaptic('success');
      }
      if (!outcome.alreadySpoken) {
        speakResponse(outcome.spokenMessage);
      }
    },
    [speakResponse, triggerHaptic]
  );

  const submitCommandText = useCallback(
    async (
      rawText: string,
      options?: { fromContinuousLoop?: boolean }
    ) => {
      const cleaned = rawText.trim();
      if (!cleaned) return;

      const now = Date.now();
      if (
        lastCommandRef.current.text.toLowerCase() === cleaned.toLowerCase() &&
        now - lastCommandRef.current.at < 1500
      ) {
        return;
      }
      lastCommandRef.current = { text: cleaned, at: now };
      continuousRetryCountRef.current = 0;

      clearResumeTimer();
      const current = settingsRef.current;

      // Always detect "Hey VisionMate" wake word whether in continuous loop OR manual/typed mic tap.
      // In continuous passive loop with wake word active, ignore background chatter that lacks the wake word.
      let effectiveText = cleaned;
      const isContinuousPassive =
        Boolean(options?.fromContinuousLoop) &&
        (current.wakeWordEnabled ?? true) &&
        !awaitingWakeCommandRef.current &&
        !pendingConfirmationRef.current;

      if (!awaitingWakeCommandRef.current && !pendingConfirmationRef.current) {
        const wakeMatch = parseWakeWordUtterance(cleaned);
        if (isContinuousPassive && !wakeMatch.detected) {
          // Even in wake-word passive mode, execute recognized direct VisionMate commands
          // (e.g. "Open AI Vision", "Go back", "Stop speaking", "Stop listening")
          // instead of silently dropping them; only ignore unrecognized background chatter.
          const directCheck = processVoiceCommand(
            cleaned,
            current.language,
            current.fontScale,
            contextRef.current,
            current.speechVolume ?? 0.85,
            current.speechRate
          );
          if (directCheck.intent === 'general_query') {
            setLiveTranscript('');
            updateAssistantState('idle');
            scheduleContinuousResume();
            return;
          }
        }
        if (wakeMatch.detected) {
          if (!wakeMatch.remainingCommand) {
            awaitingWakeCommandRef.current = true;
            setAwaitingWakeCommand(true);
            setLiveTranscript('');
            triggerHaptic('success');
            const wakeReply =
              current.language === 'kn'
                ? 'ಹೇಳಿ, ಕೇಳುತ್ತಿದ್ದೇನೆ.'
                : current.language === 'hi'
                  ? 'हाँ, बोलिए।'
                  : 'Yes, listening.';
            speakResponse(wakeReply, current.language, () => {
              if (appStateRef.current === 'active') {
                startListeningRef.current(Boolean(options?.fromContinuousLoop)).catch(() => { });
              }
            });
            return;
          }
          effectiveText = wakeMatch.remainingCommand;
        }
      }

      if (awaitingWakeCommandRef.current) {
        awaitingWakeCommandRef.current = false;
        setAwaitingWakeCommand(false);
      }

      updateAssistantState('processing');
      setErrorMessage('');
      setLiveTranscript('');

      const userTurn: VoiceTurn = {
        id: `user_${Date.now()}`,
        role: 'user',
        text: effectiveText,
        language: current.language,
        timestamp: new Date().toISOString(),
      };

      const outcome = await handleVoiceCommand({
        rawText: effectiveText,
        currentScreen: currentScreenRef.current,
        settings: current,
        context: contextRef.current,
        pendingConfirmation: pendingConfirmationRef.current,
        history: turnsRef.current,
        conversationId: conversationIdRef.current,
        accessToken: accessTokenRef.current,
        onDeferredOutcome: handleDeferredScreenOutcome,
        deps: {
          navigate: (route: VoiceRouteTarget) => {
            safeNavigateTo(route, pathname);
          },
          goBack: () => {
            safeGoBack('/dashboard', pathname);
          },
          canGoBack: () => safeCheckCanGoBack(pathname),
          updateSettings,
          setContinuousListening,
          createWorkTask: async (title: string) => {
            await createWorkTask(
              title,
              'medium',
              undefined,
              undefined,
              accessTokenRef.current
            );
          },
          logout: async () => {
            await logout();
            router.replace('/login');
          },
          speakBeforeDial: (text: string) => {
            speakResponse(text, current.language);
          },
          startEmergencyCountdown,
          cancelEmergencyCountdown,
          isEmergencyCountdownActive: () => isCountdownActiveRef.current,
          triggerEmergencySos,
          stopEmergencySharing: () => stopEmergencySharing('manual'),
          runTestEmergencyAlert: runTestAlert,
          parseRemoteCommand: parseRemoteVoiceCommand,
          sendChat: sendAssistantChat,
          registry: defaultScreenActionRegistry,
          memoryExtract: extractFromVoice,
          memorySave: saveMemory,
          memoryRecall: recallMemories,
          memoryEdit: editMemory,
          memoryRemove: removeMemory,
          memoryRemoveByDate: removeMemoriesByDate,
          memoryList: () => memoriesListRef.current,
        },
      });

      if (outcome.conversationId) {
        conversationIdRef.current = outcome.conversationId;
      }

      pendingConfirmationRef.current = outcome.pendingConfirmation;
      setPendingConfirmation(outcome.pendingConfirmation);

      contextRef.current = {
        lastIntent: outcome.intent,
        lastSuggestedRoute:
          outcome.suggestedRoute ?? contextRef.current.lastSuggestedRoute,
        lastAssistantResponse:
          outcome.intent === 'stop_speaking'
            ? contextRef.current.lastAssistantResponse
            : outcome.spokenText,
        lastHighContrastChange:
          outcome.highContrastChangedTo !== undefined
            ? outcome.highContrastChangedTo
            : contextRef.current.lastHighContrastChange,
        currentScreen: currentScreenRef.current,
        hasPendingConfirmation: Boolean(outcome.pendingConfirmation),
        pendingCallMatches:
          outcome.pendingCallMatches === null
            ? undefined
            : outcome.pendingCallMatches ?? undefined,
        pendingMemoryMatches:
          outcome.pendingMemoryMatches === null
            ? undefined
            : outcome.pendingMemoryMatches ?? undefined,
        pendingMemoryOperation:
          outcome.pendingMemoryOperation === null
            ? undefined
            : outcome.pendingMemoryOperation ?? undefined,
      };

      const assistantTurn: VoiceTurn = {
        id: `assistant_${Date.now() + 1}`,
        role: 'assistant',
        text: outcome.spokenText,
        language: outcome.responseLanguage,
        timestamp: new Date().toISOString(),
        intent: outcome.intent,
      };

      setTurns((prev) => [...prev, userTurn, assistantTurn]);
      setLastSpokenFeedback(outcome.spokenText);
      triggerHaptic(outcome.executed ? 'success' : 'light');

      recordConversationTurn({
        conversationId: conversationIdRef.current,
        source: 'voice',
        title: cleaned,
        userText: cleaned,
        assistantText: outcome.spokenText,
        language: outcome.responseLanguage,
      }).catch(() => { });

      if (outcome.intent === 'stop_speaking') {
        await stopSpeech();
        updateAssistantState('idle');
        if (continuousRef.current) {
          scheduleContinuousResume();
        }
        return;
      }

      if (outcome.deferredSpeechExpected) {
        // The mounted destination screen action will speak the real execution result.
        return;
      }

      if (outcome.shouldSpeak) {
        speakResponse(
          outcome.spokenText,
          outcome.responseLanguage,
          undefined,
          outcome.updatedSpeechRate
        );
      } else {
        updateAssistantState(outcome.pendingConfirmation ? 'awaiting-confirmation' : 'idle');
        if (continuousRef.current && outcome.intent !== 'toggle_continuous_listening') {
          scheduleContinuousResume();
        }
      }
    },
    [
      cancelEmergencyCountdown,
      clearResumeTimer,
      handleDeferredScreenOutcome,
      logout,
      pathname,
      runTestAlert,
      scheduleContinuousResume,
      setContinuousListening,
      speakResponse,
      startEmergencyCountdown,
      stopEmergencySharing,
      triggerEmergencySos,
      triggerHaptic,
      updateAssistantState,
      updateSettings,
    ]
  );

  const stopAudio = useCallback(() => {
    stopSpeech();
    if (assistantStateRef.current === 'speaking') {
      updateAssistantState(
        pendingConfirmationRef.current ? 'awaiting-confirmation' : 'idle'
      );
    }
  }, [updateAssistantState]);

  const startListening = useCallback(
    async (fromContinuousLoop = false) => {
      if (assistantStateRef.current === 'listening') {
        if (!fromContinuousLoop) {
          stopListening();
        }
        return;
      }

      clearResumeTimer();
      await stopSpeech();
      activeSessionRef.current?.abort();
      activeSessionRef.current = null;
      setErrorMessage('');
      setLiveTranscript('');

      // Skip repeated getUserMedia prompts once permission is already granted so Web Speech API keeps running cleanly
      if (permissionStatusRef.current !== 'granted') {
        updateAssistantState('requesting-permission');
        AccessibilityInfo.announceForAccessibility(
          'Requesting microphone permission so VisionMate can listen to your voice commands.'
        );
        const permResult = await requestMicrophonePermission();
        setPermissionStatus(permResult.status);

        if (permResult.status !== 'granted') {
          const msg =
            permResult.errorMessage ??
            'Microphone permission is required to use voice commands.';
          setErrorMessage(msg);
          updateAssistantState('error');
          setContinuousListening(false);
          triggerHaptic('error');
          announce(msg);
          return;
        }
      }

      let gotFinalResult = false;
      let latestPartial = '';

      const activeSess = startSpeechRecognitionSession(
        settingsRef.current.language,
        {
          onStart: () => {
            updateAssistantState('listening');
            if (!fromContinuousLoop || awaitingWakeCommandRef.current) {
              triggerHaptic('medium');
            }
          },
          onPartialResult: (partial) => {
            latestPartial = partial;
            setLiveTranscript(partial);
          },
          onFinalResult: (finalText) => {
            gotFinalResult = true;
            activeSessionRef.current = null;
            submitCommandText(finalText, { fromContinuousLoop });
          },
          onError: (friendlyMessage, code) => {
            activeSessionRef.current = null;
            if (code === 'aborted') {
              updateAssistantState('idle');
              if (continuousRef.current && appStateRef.current === 'active') {
                scheduleContinuousResume();
              }
              return;
            }
            // In continuous passive/wake-word mode, transient timeouts or busy signals resume cleanly
            if (
              continuousRef.current &&
              (code === 'no-speech' || code === 'speech-timeout' || code === 'busy') &&
              appStateRef.current === 'active'
            ) {
              if (awaitingWakeCommandRef.current) {
                awaitingWakeCommandRef.current = false;
                setAwaitingWakeCommand(false);
              }
              updateAssistantState('idle');
              scheduleContinuousResume();
              return;
            }
            if (
              continuousRef.current &&
              appStateRef.current === 'active' &&
              code !== 'not-allowed' &&
              code !== 'service-not-allowed' &&
              continuousRetryCountRef.current < 3
            ) {
              continuousRetryCountRef.current += 1;
              updateAssistantState('idle');
              clearResumeTimer();
              resumeTimerRef.current = setTimeout(() => {
                if (continuousRef.current && appStateRef.current === 'active') {
                  startListeningRef.current(true).catch(() => { });
                }
              }, 1200);
              return;
            }
            if (code === 'not-allowed' || code === 'service-not-allowed') {
              if (engineMode === 'native' || engineMode === 'web-speech') {
                setPermissionStatus('denied');
              }
              setContinuousListening(false);
            }
            setErrorMessage(friendlyMessage);
            updateAssistantState('error');
            triggerHaptic('error');
            announce(friendlyMessage);
          },
          onEnd: () => {
            activeSessionRef.current = null;
            if (!gotFinalResult) {
              const fallbackText = latestPartial.trim();
              if (fallbackText) {
                gotFinalResult = true;
                submitCommandText(fallbackText, { fromContinuousLoop });
                return;
              }
              if (assistantStateRef.current === 'listening') {
                updateAssistantState('idle');
              }
              if (continuousRef.current && appStateRef.current === 'active') {
                scheduleContinuousResume();
              }
            }
          },
        }
      );

      if (!activeSess) {
        updateAssistantState('error');
        setContinuousListening(false);
        return;
      }

      activeSessionRef.current = activeSess;
    },
    [
      announce,
      clearResumeTimer,
      engineMode,
      scheduleContinuousResume,
      setContinuousListening,
      setPermissionStatus,
      stopListening,
      submitCommandText,
      triggerHaptic,
      updateAssistantState,
    ]
  );

  startListeningRef.current = startListening;

  useEffect(() => {
    const unsubSpeech = subscribeSpeechPlayback((speaking) => {
      if (speaking) {
        clearResumeTimer();
        if (
          assistantStateRef.current !== 'listening' &&
          assistantStateRef.current !== 'processing'
        ) {
          updateAssistantState('speaking');
        }
      } else if (assistantStateRef.current === 'speaking') {
        updateAssistantState(
          pendingConfirmationRef.current ? 'awaiting-confirmation' : 'idle'
        );
        scheduleContinuousResume();
      }
    });
    return unsubSpeech;
  }, [clearResumeTimer, scheduleContinuousResume, updateAssistantState]);

  const toggleContinuousListening = useCallback(async () => {
    const next = !continuousRef.current;
    const lang = settingsRef.current.language;

    if (next && permissionStatusRef.current !== 'granted') {
      const permResult = await requestMicrophonePermission();
      setPermissionStatus(permResult.status);
      if (permResult.status !== 'granted') {
        const err =
          permResult.errorMessage ??
          'Microphone permission is required for hands-free listening.';
        setErrorMessage(err);
        updateAssistantState('error');
        triggerHaptic('error');
        announce(err);
        return;
      }
    }

    setContinuousListening(next);
    const wakeHint =
      settingsRef.current.wakeWordEnabled ?? true
        ? lang === 'kn'
          ? ' ಪ್ರಾರಂಭಿಸಲು ಹೇ ವಿಷನ್‌ಮೇಟ್ ಎಂದು ಹೇಳಿ.'
          : lang === 'hi'
            ? ' शुरू करने के लिए हे विज़नमेट बोलें।'
            : ' Say Hey VisionMate before any command.'
        : '';
    const msg = next
      ? lang === 'kn'
        ? `ನಿರಂತರ ಹ್ಯಾಂಡ್ಸ್-ಫ್ರೀ ಆಲಿಸುವಿಕೆ ಆನ್ ಮಾಡಲಾಗಿದೆ.${wakeHint}`
        : lang === 'hi'
          ? `निरंतर हैंड्स-फ्री सुनना चालू हो गया है।${wakeHint}`
          : `Continuous hands-free listening enabled.${wakeHint}`
      : lang === 'kn'
        ? 'ನಿರಂತರ ಹ್ಯಾಂಡ್ಸ್-ಫ್ರೀ ಆಲಿಸುವಿಕೆ ಆಫ್ ಮಾಡಲಾಗಿದೆ.'
        : lang === 'hi'
          ? 'निरंतर हैंड्स-फ्री सुनना बंद कर दिया गया है।'
          : 'Continuous hands-free listening disabled.';

    speakResponse(msg, lang);
  }, [
    announce,
    setContinuousListening,
    setPermissionStatus,
    speakResponse,
    triggerHaptic,
    updateAssistantState,
  ]);

  const confirmPendingAction = useCallback(async () => {
    const pending = pendingConfirmationRef.current;
    if (!pending) return;
    pendingConfirmationRef.current = null;
    setPendingConfirmation(null);
    updateAssistantState('processing');
    try {
      const outcome = await pending.confirm();
      speakResponse(outcome.spokenMessage);
    } catch {
      speakResponse('Could not complete the confirmed action.');
    }
  }, [speakResponse, updateAssistantState]);

  const cancelPendingAction = useCallback(() => {
    const pending = pendingConfirmationRef.current;
    pendingConfirmationRef.current = null;
    setPendingConfirmation(null);
    const msg = pending?.cancelMessage ?? 'Action cancelled.';
    speakResponse(msg);
  }, [speakResponse]);

  const describeCurrentScreen = useCallback(() => {
    const description = defaultScreenActionRegistry.getScreenDescription(
      currentScreenRef.current,
      settingsRef.current.language
    );
    speakResponse(description);
  }, [speakResponse]);

  const openDeviceSettings = useCallback(() => {
    if (Platform.OS !== 'web') {
      Linking.openSettings().catch(() => { });
    }
  }, []);

  const clearTurns = useCallback(() => {
    stopSpeech();
    setTurns([]);
    setLiveTranscript('');
    setErrorMessage('');
    setLastSpokenFeedback('');
    pendingConfirmationRef.current = null;
    setPendingConfirmation(null);
    contextRef.current = {};
    conversationIdRef.current = `voice_${Date.now()}`;
    updateAssistantState('idle');
    announce('Voice session cleared.', { speak: false });
  }, [announce, updateAssistantState]);

  const registerScreenActions = useCallback(
    (screenId: ScreenId, handlers: ScreenActionHandlers) => {
      return defaultScreenActionRegistry.register(screenId, handlers);
    },
    []
  );

  const value = useMemo<VoiceCommandContextValue>(
    () => ({
      engineMode,
      permissionStatus,
      assistantState,
      liveTranscript,
      errorMessage,
      lastSpokenFeedback,
      turns,
      currentScreen,
      continuousListening,
      awaitingWakeCommand,
      setContinuousListening,
      toggleContinuousListening,
      pendingConfirmation,
      confirmPendingAction,
      cancelPendingAction,
      startListening,
      stopListening,
      stopAudio,
      submitCommandText,
      describeCurrentScreen,
      openDeviceSettings,
      clearTurns,
      speakResponse,
      registerScreenActions,
    }),
    [
      assistantState,
      awaitingWakeCommand,
      cancelPendingAction,
      clearTurns,
      confirmPendingAction,
      continuousListening,
      currentScreen,
      describeCurrentScreen,
      engineMode,
      errorMessage,
      lastSpokenFeedback,
      liveTranscript,
      openDeviceSettings,
      pendingConfirmation,
      permissionStatus,
      registerScreenActions,
      setContinuousListening,
      speakResponse,
      startListening,
      stopAudio,
      stopListening,
      submitCommandText,
      toggleContinuousListening,
      turns,
    ]
  );

  return (
    <VoiceCommandContext.Provider value={value}>
      {children}
    </VoiceCommandContext.Provider>
  );
}

export function useVoiceCommands(): VoiceCommandContextValue {
  const ctx = useContext(VoiceCommandContext);
  if (!ctx) {
    throw new Error(
      'useVoiceCommands must be used within a VoiceCommandProvider'
    );
  }
  return ctx;
}
