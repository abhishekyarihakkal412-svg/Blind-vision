/// <reference types="jest" />
jest.mock('expo-audio', () => ({
  getRecordingPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true })),
}));

jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  requireOptionalNativeModule: jest.fn((name: string) => {
    if (name !== 'ExpoSpeechRecognition') return null;
    return {
      addListener: (event: string, cb: (payload?: unknown) => void) => {
        mockListeners[event] = mockListeners[event] || [];
        mockListeners[event].push(cb);
        return {
          remove: () => {
            mockListeners[event] = (mockListeners[event] || []).filter((fn) => fn !== cb);
          },
        };
      },
      start: (...args: unknown[]) => mockStart(...args),
      stop: (...args: unknown[]) => mockStop(...args),
      abort: (...args: unknown[]) => mockAbort(...args),
    };
  }),
}));

import { Platform } from 'react-native';
import { DEFAULT_ACCESSIBILITY_SETTINGS } from '@/constants';
import { startSpeechRecognitionSession } from '@/services/speechRecognition';
import { handleVoiceCommand, ScreenActionRegistry, VoiceHandlerDependencies } from '@/services/voiceCommandHandler';
import { processVoiceCommand } from '@/services/voiceCommandProcessor';
import { VoiceRouteTarget } from '@/types';

const mockListeners: Record<string, ((payload?: unknown) => void)[]> = {};
const mockStart = jest.fn();
const mockStop = jest.fn();
const mockAbort = jest.fn();

jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    addListener: (event: string, cb: (payload?: unknown) => void) => {
      mockListeners[event] = mockListeners[event] || [];
      mockListeners[event].push(cb);
      return {
        remove: () => {
          mockListeners[event] = (mockListeners[event] || []).filter((fn) => fn !== cb);
        },
      };
    },
    start: (...args: unknown[]) => mockStart(...args),
    stop: (...args: unknown[]) => mockStop(...args),
    abort: (...args: unknown[]) => mockAbort(...args),
  },
}));

function createDeps() {
  const registry = new ScreenActionRegistry();
  const routes: VoiceRouteTarget[] = [];
  let goBackCount = 0;
  let continuousState = true;
  const deps: VoiceHandlerDependencies = {
    registry,
    navigate: (r) => routes.push(r),
    goBack: () => {
      goBackCount += 1;
    },
    canGoBack: () => true,
    updateSettings: jest.fn(async () => {}),
    setContinuousListening: (enabled) => {
      continuousState = enabled;
    },
    createWorkTask: jest.fn(async () => {}),
    logout: jest.fn(async () => {}),
  };
  return { deps, routes, getGoBackCount: () => goBackCount, isContinuous: () => continuousState };
}

describe('Continuous Listening & Voice Command Execution', () => {
  beforeEach(() => {
    Object.keys(mockListeners).forEach((k) => delete mockListeners[k]);
    mockStart.mockClear();
    mockStop.mockClear();
    mockAbort.mockClear();
  });

  it('normalizes case, extra spaces, and punctuation across all core commands', () => {
    expect(processVoiceCommand('  OPEN   AI   VISION!  ', 'en', 1).intent).toBe('open_vision_info');
    expect(processVoiceCommand('Open  Document  Reader.', 'en', 1).intent).toBe('open_document_info');
    expect(processVoiceCommand('open smart navigation?', 'en', 1).intent).toBe('open_navigation');
    expect(processVoiceCommand('  GO   BACK! ', 'en', 1).intent).toBe('go_back');
    expect(processVoiceCommand('Return  to  Home.', 'en', 1).intent).toBe('open_dashboard');
    expect(processVoiceCommand('STOP   SPEAKING!', 'en', 1).intent).toBe('stop_speaking');
    expect(processVoiceCommand('Repeat the last response?', 'en', 1).intent).toBe('follow_up_repeat');
    expect(processVoiceCommand('Stop   listening.', 'en', 1).intent).toBe('toggle_continuous_listening');
  });

  it('executes navigation, back, home, stop speaking, repeat, and stop listening actions', async () => {
    const env = createDeps();

    const rVision = await handleVoiceCommand({
      rawText: 'Open AI Vision.',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(rVision.navigatedTo).toBe('/vision');

    const rDoc = await handleVoiceCommand({
      rawText: 'Open Document Reader',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(rDoc.navigatedTo).toBe('/document-reader');

    const rNav = await handleVoiceCommand({
      rawText: 'Open Smart Navigation',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(rNav.navigatedTo).toBe('/navigation');

    await handleVoiceCommand({
      rawText: 'Go back',
      currentScreen: 'navigation',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(env.getGoBackCount()).toBe(1);

    const rHome = await handleVoiceCommand({
      rawText: 'Return to Home',
      currentScreen: 'vision',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(rHome.navigatedTo).toBe('/dashboard');

    const rStopSpeak = await handleVoiceCommand({
      rawText: 'Stop speaking',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(rStopSpeak.intent).toBe('stop_speaking');

    const rRepeat = await handleVoiceCommand({
      rawText: 'Repeat the last response',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [
        {
          id: 'h1',
          role: 'assistant',
          text: 'A red notebook is on the table.',
          language: 'en',
          timestamp: new Date().toISOString(),
        },
      ],
      deps: env.deps,
    });
    expect(rRepeat.spokenText).toContain('A red notebook is on the table.');

    await handleVoiceCommand({
      rawText: 'Stop Listening',
      currentScreen: 'dashboard',
      settings: DEFAULT_ACCESSIBILITY_SETTINGS,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(env.isContinuous()).toBe(false);
  });

  it('prevents duplicate final recognition events and handles recognition errors cleanly', () => {
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    try {
      const onFinalResult = jest.fn();
      const onError = jest.fn();
      const onEnd = jest.fn();

      const sess = startSpeechRecognitionSession('en', {
        onFinalResult,
        onError,
        onEnd,
      });
      expect(sess).not.toBeNull();
      expect(mockStart).toHaveBeenCalledTimes(1);

      // Emit duplicate final results — only the first should fire onFinalResult
      mockListeners.result?.forEach((fn) => fn({ isFinal: true, results: [{ transcript: 'Open AI Vision' }] }));
      mockListeners.result?.forEach((fn) => fn({ isFinal: true, results: [{ transcript: 'Open AI Vision' }] }));
      expect(onFinalResult).toHaveBeenCalledTimes(1);
      expect(onFinalResult).toHaveBeenCalledWith('Open AI Vision');
      expect(mockStop).toHaveBeenCalledTimes(1);

      mockListeners.end?.forEach((fn) => fn());
      expect(onEnd).toHaveBeenCalledTimes(1);

      // New session error handling
      startSpeechRecognitionSession('en', { onError });
      mockListeners.error?.forEach((fn) => fn({ error: 'no-speech', message: '' }));
      expect(onError).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }
  });
});
