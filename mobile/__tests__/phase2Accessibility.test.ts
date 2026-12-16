/// <reference types="jest" />
import { DEFAULT_ACCESSIBILITY_SETTINGS } from '@/constants';
import { buildStructuredPages } from '@/services/documentService';
import { filterAndSortPlacesWithinRadius } from '@/services/navigationService';
import {
  getLastSpokenText,
  isSpeechPlaying,
  speakText,
  stopSpeech,
  subscribeSpeechPlayback,
} from '@/services/speech';
import {
  handleVoiceCommand,
  ScreenActionRegistry,
  VoiceHandlerDependencies,
} from '@/services/voiceCommandHandler';
import { NavigationPlace, VoiceRouteTarget } from '@/types';

function createVoiceEnv() {
  const registry = new ScreenActionRegistry();
  const navigatedRoutes: VoiceRouteTarget[] = [];
  let goBackCalls = 0;
  let settingsState = { ...DEFAULT_ACCESSIBILITY_SETTINGS };

  const deps: VoiceHandlerDependencies = {
    registry,
    navigate: (route) => navigatedRoutes.push(route),
    goBack: () => {
      goBackCalls += 1;
    },
    canGoBack: () => true,
    updateSettings: async (patch) => {
      settingsState = { ...settingsState, ...patch };
    },
    setContinuousListening: jest.fn(),
    createWorkTask: jest.fn(async () => {}),
    logout: jest.fn(async () => {}),
  };

  return { registry, deps, navigatedRoutes, getGoBackCalls: () => goBackCalls, settingsState };
}

describe('Phase 2 Accessibility Verification Suite', () => {
  it('TEST 3: Voice commands navigate to Vision, Document Reader, Smart Navigation, Go back, Return to Home, Stop speaking, and Repeat last response', async () => {
    const env = createVoiceEnv();

    const r1 = await handleVoiceCommand({
      rawText: 'Open AI Vision',
      currentScreen: 'dashboard',
      settings: env.settingsState,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(r1.navigatedTo).toBe('/vision');

    const r2 = await handleVoiceCommand({
      rawText: 'Open Document Reader',
      currentScreen: 'dashboard',
      settings: env.settingsState,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(r2.navigatedTo).toBe('/document-reader');

    const r3 = await handleVoiceCommand({
      rawText: 'Open Smart Navigation',
      currentScreen: 'dashboard',
      settings: env.settingsState,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(r3.navigatedTo).toBe('/navigation');

    const r4 = await handleVoiceCommand({
      rawText: 'Go back',
      currentScreen: 'navigation',
      settings: env.settingsState,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(r4.executed).toBe(true);
    expect(env.getGoBackCalls()).toBe(1);

    const r5 = await handleVoiceCommand({
      rawText: 'Return to Home',
      currentScreen: 'vision',
      settings: env.settingsState,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(r5.navigatedTo).toBe('/dashboard');

    const r6 = await handleVoiceCommand({
      rawText: 'Stop speaking',
      currentScreen: 'vision',
      settings: env.settingsState,
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(r6.intent).toBe('stop_speaking');
    expect(r6.shouldSpeak).toBe(false);

    const r7 = await handleVoiceCommand({
      rawText: 'Repeat the last response',
      currentScreen: 'vision',
      settings: env.settingsState,
      context: {},
      pendingConfirmation: null,
      history: [
        {
          id: 't1',
          role: 'assistant',
          text: 'A wooden desk with a laptop is ahead.',
          language: 'en',
          intent: 'vision_analyze',
          timestamp: new Date().toISOString(),
        },
      ],
      deps: env.deps,
    });
    expect(r7.executed).toBe(true);
    expect(r7.spokenText).toContain('A wooden desk with a laptop is ahead.');
  });

  it('TEST 5: Document Reader structures pages and paragraphs cleanly', () => {
    const sample =
      'CHAPTER 1 INTRODUCTION\n\nVisionMate helps blind users read documents.\n\nSecond paragraph with key details.';
    const pages = buildStructuredPages(sample);
    expect(pages.length).toBeGreaterThanOrEqual(1);
    expect(pages[0].paragraphs.length).toBeGreaterThanOrEqual(2);
    expect(pages[0].paragraphs.join(' ')).toContain('VisionMate helps blind users read documents.');
  });

  it('TEST 6: Smart Navigation computes Haversine distances, sorts nearest-first, and enforces 50 km radius', () => {
    const originLat = 15.329;
    const originLng = 74.764;
    const places: NavigationPlace[] = [
      {
        id: 'far_away',
        name: 'Far Hospital',
        category: 'hospital',
        address: 'Distant City',
        latitude: 12.9716,
        longitude: 77.5946,
        distanceMeters: 0,
      },
      {
        id: 'mid',
        name: 'City Clinic',
        category: 'clinic',
        address: 'Main Road',
        latitude: 15.335,
        longitude: 74.77,
        distanceMeters: 0,
      },
      {
        id: 'near',
        name: 'Local Pharmacy',
        category: 'pharmacy',
        address: 'Market Cross',
        latitude: 15.33,
        longitude: 74.765,
        distanceMeters: 0,
      },
    ];

    const filtered = filterAndSortPlacesWithinRadius(places, originLat, originLng, 50000);
    expect(filtered.map((p) => p.id)).toEqual(['near', 'mid']);
    expect(filtered[0].distanceMeters).toBeLessThan(filtered[1].distanceMeters);
  });

  it('TEST 8: Audio playback tracks last spoken text and stops cleanly on stopSpeech()', async () => {
    const states: boolean[] = [];
    const unsub = subscribeSpeechPlayback((s) => states.push(s));

    await speakText('Testing VisionMate audio feedback.');
    expect(getLastSpokenText()).toBe('Testing VisionMate audio feedback.');
    expect(isSpeechPlaying()).toBe(true);

    await stopSpeech();
    expect(isSpeechPlaying()).toBe(false);
    expect(states).toContain(true);
    expect(states[states.length - 1]).toBe(false);
    unsub();
  });
});
