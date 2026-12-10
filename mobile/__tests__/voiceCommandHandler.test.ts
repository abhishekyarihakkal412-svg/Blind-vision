/// <reference types="jest" />
import { DEFAULT_ACCESSIBILITY_SETTINGS } from '@/constants';
import {
  handleVoiceCommand,
  ScreenActionRegistry,
  VoiceHandlerDependencies,
} from '@/services/voiceCommandHandler';
import { ScreenId, VoiceRouteTarget } from '@/types';

function createMockEnv() {
  const registry = new ScreenActionRegistry();
  const navigatedRoutes: VoiceRouteTarget[] = [];
  let goBackCalls = 0;
  let canGoBackValue = true;
  let settingsState = { ...DEFAULT_ACCESSIBILITY_SETTINGS };
  const createdTasks: string[] = [];
  let loggedOut = false;
  let continuousEnabled = false;

  const deps: VoiceHandlerDependencies = {
    registry,
    navigate: (route) => {
      navigatedRoutes.push(route);
    },
    goBack: () => {
      goBackCalls += 1;
    },
    canGoBack: () => canGoBackValue,
    updateSettings: async (patch) => {
      settingsState = { ...settingsState, ...patch };
    },
    setContinuousListening: (enabled) => {
      continuousEnabled = enabled;
    },
    createWorkTask: async (title) => {
      createdTasks.push(title);
    },
    logout: async () => {
      loggedOut = true;
    },
  };

  return {
    registry,
    deps,
    getNavigated: () => navigatedRoutes,
    getGoBackCalls: () => goBackCalls,
    setCanGoBack: (val: boolean) => {
      canGoBackValue = val;
    },
    getSettings: () => settingsState,
    getCreatedTasks: () => createdTasks,
    isLoggedOut: () => loggedOut,
    isContinuousEnabled: () => continuousEnabled,
  };
}

describe('VoiceCommandHandler end-to-end 12 action scenarios', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('1 & 12. Open AI Vision navigates to /vision, activates camera when allowed, and reports permission denial honestly', async () => {
    const env = createMockEnv();
    let deferredOutcome: { success: boolean; spokenMessage: string } | null = null;

    const res = await handleVoiceCommand({
      rawText: 'Open AI Vision',
      currentScreen: 'dashboard',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      onDeferredOutcome: (o) => {
        deferredOutcome = o;
      },
      deps: env.deps,
    });

    expect(res.navigatedTo).toBe('/vision');
    expect(env.getNavigated()).toEqual(['/vision']);

    let cameraActivated = false;
    env.registry.register('vision', {
      startCamera: async () => {
        cameraActivated = true;
        return {
          success: true,
          spokenMessage: 'AI Vision is ready. You can describe an image.',
        };
      },
    });
    jest.runAllTimers();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(cameraActivated).toBe(true);
    expect(deferredOutcome).toEqual({
      success: true,
      spokenMessage: 'AI Vision is ready. You can describe an image.',
    });

    // Scenario 12: Camera permission denied when already on AI Vision
    env.registry.register('vision', {
      startCamera: async () => ({
        success: false,
        spokenMessage: 'Camera permission was denied.',
        errorCode: 'permission_denied',
      }),
    });
    const denied = await handleVoiceCommand({
      rawText: 'Start camera',
      currentScreen: 'vision',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(denied.executed).toBe(false);
    expect(denied.spokenText).toContain('Camera permission was denied');
  });

  it('2 & 3. Open document assistant navigates cleanly, Read my PDF checks active document and reads or prompts selection', async () => {
    const env = createMockEnv();
    const openDoc = await handleVoiceCommand({
      rawText: 'Open document assistant',
      currentScreen: 'dashboard',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(openDoc.navigatedTo).toBe('/document-reader');

    // Missing document returns honest prompt
    env.registry.register('document-reader', {
      readDocument: async () => ({
        success: false,
        spokenMessage: 'Please select a document first.',
        errorCode: 'missing_document',
      }),
    });
    const missingDocRes = await handleVoiceCommand({
      rawText: 'Read my PDF',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(missingDocRes.executed).toBe(false);
    expect(missingDocRes.spokenText).toBe('Please select a document first.');

    // Loaded document reads real text
    env.registry.register('document-reader', {
      readDocument: async () => ({
        success: true,
        spokenMessage: 'Invoice total is 500 rupees.',
      }),
    });
    const readDocRes = await handleVoiceCommand({
      rawText: 'Read my PDF',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(readDocRes.executed).toBe(true);
    expect(readDocRes.spokenText).toContain('500 rupees');
  });

  it('4 & 5. Create my resume and Draft an email navigate and execute workflows, and Send email requires confirmation', async () => {
    const env = createMockEnv();
    let resumeRan = false;
    let emailRan = false;
    let sendEmailCalled = false;

    env.registry.register('work-assistant', {
      hasEmailDraft: () => true,
      createResume: async () => {
        resumeRan = true;
        return { success: true, spokenMessage: 'Resume builder ready.' };
      },
      draftEmail: async () => {
        emailRan = true;
        return { success: true, spokenMessage: 'Email drafter ready.' };
      },
      sendEmail: async () => {
        sendEmailCalled = true;
        return { success: true, spokenMessage: 'Opening email app.' };
      },
    });

    const resumeRes = await handleVoiceCommand({
      rawText: 'Create my resume',
      currentScreen: 'work-assistant',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(resumeRes.executed).toBe(true);
    expect(resumeRan).toBe(true);

    const emailRes = await handleVoiceCommand({
      rawText: 'Draft an email',
      currentScreen: 'work-assistant',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(emailRes.executed).toBe(true);
    expect(emailRan).toBe(true);

    // Send email must ask confirmation first!
    const sendPrompt = await handleVoiceCommand({
      rawText: 'Send email',
      currentScreen: 'work-assistant',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(sendEmailCalled).toBe(false);
    expect(sendPrompt.pendingConfirmation).not.toBeNull();

    // Saying Yes triggers real action
    const confirmed = await handleVoiceCommand({
      rawText: 'Yes',
      currentScreen: 'work-assistant',
      settings: env.getSettings(),
      context: { hasPendingConfirmation: true },
      pendingConfirmation: sendPrompt.pendingConfirmation,
      history: [],
      deps: env.deps,
    });
    expect(confirmed.executed).toBe(true);
    expect(sendEmailCalled).toBe(true);
  });

  it('6, 7 & 8. Open settings, update theme/volume, Go back, and Go to home execute properly', async () => {
    const env = createMockEnv();
    const settingsNav = await handleVoiceCommand({
      rawText: 'Open settings',
      currentScreen: 'dashboard',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(settingsNav.navigatedTo).toBe('/accessibility-settings');

    const lightRes = await handleVoiceCommand({
      rawText: 'Enable light mode',
      currentScreen: 'accessibility-settings',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(lightRes.executed).toBe(true);
    expect(env.getSettings().themeMode).toBe('light');

    const backRes = await handleVoiceCommand({
      rawText: 'Go back',
      currentScreen: 'accessibility-settings',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(backRes.executed).toBe(true);
    expect(env.getGoBackCalls()).toBe(1);

    const homeRes = await handleVoiceCommand({
      rawText: 'Go to home',
      currentScreen: 'vision',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(homeRes.navigatedTo).toBe('/dashboard');
  });

  it('9, 10 & 11. Kannada, Hindi, unknown command, and invalid remote route safety', async () => {
    const env = createMockEnv();

    const knRes = await handleVoiceCommand({
      rawText: 'AI Vision ತೆರೆಯಿರಿ',
      currentScreen: 'dashboard',
      settings: { ...env.getSettings(), language: 'kn' },
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(knRes.navigatedTo).toBe('/vision');
    expect(knRes.responseLanguage).toBe('kn');

    const hiRes = await handleVoiceCommand({
      rawText: 'सेटिंग्स खोलें',
      currentScreen: 'dashboard',
      settings: { ...env.getSettings(), language: 'hi' },
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(hiRes.navigatedTo).toBe('/accessibility-settings');
    expect(hiRes.responseLanguage).toBe('hi');

    // Unknown command with dangerous LLM target_route gets rejected safely
    const dangerousRemoteEnv = createMockEnv();
    dangerousRemoteEnv.deps.parseRemoteCommand = async () => ({
      intent: 'non_existent_evil_intent',
      response_text: 'Hack',
      target_route: '/admin/drop-db' as unknown as ScreenId,
    });

    const unknownRes = await handleVoiceCommand({
      rawText: 'blorp xyzzy unknown phrase',
      currentScreen: 'dashboard',
      settings: dangerousRemoteEnv.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: dangerousRemoteEnv.deps,
    });
    expect(unknownRes.intent).toBe('general_query');
    expect(unknownRes.navigatedTo).toBeUndefined();
    expect(unknownRes.spokenText).toContain('help');
  });

  it('13. Hands-free AI Vision capture, read-text mode, Document page/paragraph/pause/headings/tables, and Onboarding guest demo', async () => {
    const env = createMockEnv();
    let captured = false;
    let readTextRan = false;
    let jumpedPage = 0;
    let paused = false;
    let repeatedPara = false;
    let headingsRead = false;
    let tablesRead = false;
    let askedQuestion = '';
    let guestSignedIn = false;

    env.registry.register('vision', {
      capturePhoto: async () => {
        captured = true;
        return { success: true, spokenMessage: 'Photo description ready.' };
      },
      readTextVision: async () => {
        readTextRan = true;
        return { success: true, spokenMessage: 'Detected label text: Aspirin.' };
      },
    });

    env.registry.register('document-reader', {
      jumpToPage: async (pageNumber) => {
        jumpedPage = pageNumber;
        return { success: true, alreadySpoken: true, spokenMessage: `Reading page ${pageNumber}` };
      },
      pauseDocument: async () => {
        paused = true;
        return { success: true, alreadySpoken: true, spokenMessage: 'Paused' };
      },
      repeatParagraph: async () => {
        repeatedPara = true;
        return { success: true, alreadySpoken: true, spokenMessage: 'Paragraph repeated' };
      },
      readHeadings: async () => {
        headingsRead = true;
        return { success: true, spokenMessage: 'Headings: 1. Summary.' };
      },
      readTables: async () => {
        tablesRead = true;
        return { success: true, spokenMessage: 'Table 1: Rent 1000.' };
      },
      askDocument: async (q) => {
        askedQuestion = q ?? '';
        return { success: true, spokenMessage: 'Due Friday.' };
      },
    });

    env.registry.register('login', {
      loginGuestDemo: async () => {
        guestSignedIn = true;
        return { success: true, alreadySpoken: true, spokenMessage: 'Guest signed in' };
      },
    });

    await handleVoiceCommand({
      rawText: 'Capture photo',
      currentScreen: 'vision',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(captured).toBe(true);

    await handleVoiceCommand({
      rawText: 'Read text',
      currentScreen: 'vision',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(readTextRan).toBe(true);

    await handleVoiceCommand({
      rawText: 'Go to page 3',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(jumpedPage).toBe(3);

    await handleVoiceCommand({
      rawText: 'Pause reading',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(paused).toBe(true);

    await handleVoiceCommand({
      rawText: 'Repeat paragraph',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(repeatedPara).toBe(true);

    await handleVoiceCommand({
      rawText: 'Read headings',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(headingsRead).toBe(true);

    await handleVoiceCommand({
      rawText: 'Read tables',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(tablesRead).toBe(true);

    await handleVoiceCommand({
      rawText: 'When is the deadline?',
      currentScreen: 'document-reader',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(askedQuestion).toBe('When is the deadline?');

    await handleVoiceCommand({
      rawText: 'Continue as guest',
      currentScreen: 'login',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(guestSignedIn).toBe(true);
  });

  it('executes Smart Voice Navigation commands, option confirmation, pause/resume, and stop safety confirmation', async () => {
    const env = createMockEnv();
    let searchedQuery = '';
    let selectedOption = 0;
    let routeActive = false;
    let paused = false;

    const unregister = env.registry.register('navigation', {
      navFindPlace: async (q?: string) => {
        searchedQuery = q || '';
        return {
          success: true,
          spokenMessage: `Found City Hospital for ${searchedQuery}. Say Option 1 to select.`,
        };
      },
      navSelectOption: async (idx: number) => {
        selectedOption = idx;
        return {
          success: true,
          spokenMessage: 'Selected City Hospital. Say yes to start.',
        };
      },
      navConfirmStart: async () => {
        routeActive = true;
        return {
          success: true,
          spokenMessage: 'Walking guidance started.',
        };
      },
      navHasActiveRoute: () => routeActive,
      navRepeatInstruction: async () => ({
        success: true,
        spokenMessage: 'Walk straight for 120 meters.',
      }),
      navPause: async () => {
        paused = true;
        return { success: true, spokenMessage: 'Instructions paused.' };
      },
      navResume: async () => {
        paused = false;
        return { success: true, spokenMessage: 'Instructions resumed.' };
      },
      navStop: async () => {
        routeActive = false;
        return { success: true, spokenMessage: 'Navigation stopped.' };
      },
      navWhereAmI: async () => ({
        success: true,
        spokenMessage: 'You are near MG Road.',
      }),
      navHowFar: async () => ({
        success: true,
        spokenMessage: '450 meters remaining.',
      }),
    });

    const findRes = await handleVoiceCommand({
      rawText: 'Take me to the nearest hospital',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(findRes.executed).toBe(true);
    expect(searchedQuery.toLowerCase()).toContain('hospital');

    const pickRes = await handleVoiceCommand({
      rawText: 'Select option 1',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(selectedOption).toBe(1);
    expect(pickRes.pendingConfirmation).not.toBeNull();

    const confirmStartRes = await handleVoiceCommand({
      rawText: 'Yes',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: pickRes.pendingConfirmation,
      history: [],
      deps: env.deps,
    });
    expect(confirmStartRes.executed).toBe(true);
    expect(routeActive).toBe(true);

    const repeatRes = await handleVoiceCommand({
      rawText: 'Repeat the last direction',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(repeatRes.spokenText).toContain('120 meters');

    await handleVoiceCommand({
      rawText: 'Pause navigation',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(paused).toBe(true);

    await handleVoiceCommand({
      rawText: 'Resume navigation',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(paused).toBe(false);

    const whereRes = await handleVoiceCommand({
      rawText: 'Where am I now?',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(whereRes.spokenText).toContain('MG Road');

    const farRes = await handleVoiceCommand({
      rawText: 'How far is my destination?',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(farRes.spokenText).toContain('450 meters');

    const stopAsk = await handleVoiceCommand({
      rawText: 'Stop navigation',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(stopAsk.pendingConfirmation).not.toBeNull();
    expect(routeActive).toBe(true);

    const cancelStop = await handleVoiceCommand({
      rawText: 'No',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: stopAsk.pendingConfirmation,
      history: [],
      deps: env.deps,
    });
    expect(cancelStop.intent).toBe('cancel_action');
    expect(routeActive).toBe(true);

    const confirmStop = await handleVoiceCommand({
      rawText: 'Yes',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: stopAsk.pendingConfirmation,
      history: [],
      deps: env.deps,
    });
    expect(confirmStop.executed).toBe(true);
    expect(routeActive).toBe(false);

    unregister();

    // Verify voice Yes/No works even when start dialog was opened by touch
    let touchPending = true;
    let touchCancelled = false;
    const unregisterTouch = env.registry.register('navigation', {
      navHasPendingStart: () => touchPending,
      navCancelStart: async () => {
        touchPending = false;
        touchCancelled = true;
        return { success: true, spokenMessage: 'Cancelled.', alreadySpoken: true };
      },
      navConfirmStart: async () => {
        touchPending = false;
        return { success: true, spokenMessage: 'Started.', alreadySpoken: true };
      },
    });
    const voiceCancelTouch = await handleVoiceCommand({
      rawText: 'No',
      currentScreen: 'navigation',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(voiceCancelTouch.intent).toBe('cancel_action');
    expect(touchCancelled).toBe(true);
    unregisterTouch();
  });

  it('supports hands-free Work Assistant form field dictation and draft readout', async () => {
    const env = createMockEnv();
    const fields: Record<string, string> = {};
    let readRequested: string | undefined;

    const unregister = env.registry.register('work-assistant', {
      setWorkField: async (field: string, value: string) => {
        fields[field] = value;
        return { success: true, spokenMessage: `Set ${field} to ${value}.` };
      },
      readWorkDraft: async (draftType?: 'email' | 'resume') => {
        readRequested = draftType ?? 'email';
        return { success: true, spokenMessage: 'Reading draft.' };
      },
    });

    const subjRes = await handleVoiceCommand({
      rawText: 'Set subject to Leave Application',
      currentScreen: 'work-assistant',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(subjRes.executed).toBe(true);
    expect(fields.subject).toBe('Leave Application');

    const nameRes = await handleVoiceCommand({
      rawText: 'Set my name to Asha Rao',
      currentScreen: 'work-assistant',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(nameRes.executed).toBe(true);
    expect(fields.fullName).toBe('Asha Rao');

    await handleVoiceCommand({
      rawText: 'Read my email draft',
      currentScreen: 'work-assistant',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(readRequested).toBe('email');

    unregister();

    const startLoopRes = await handleVoiceCommand({
      rawText: 'Enable hands free mode',
      currentScreen: 'dashboard',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(startLoopRes.executed).toBe(true);
    expect(env.isContinuousEnabled()).toBe(true);

    const stopLoopRes = await handleVoiceCommand({
      rawText: 'Stop continuous listening',
      currentScreen: 'dashboard',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(stopLoopRes.executed).toBe(true);
    expect(env.isContinuousEnabled()).toBe(false);

    // Wake-word prefixed command strips "Hey VisionMate" and navigates cleanly
    const wakePrefixed = await handleVoiceCommand({
      rawText: 'Hey VisionMate, open settings',
      currentScreen: 'dashboard',
      settings: env.getSettings(),
      context: {},
      pendingConfirmation: null,
      history: [],
      deps: env.deps,
    });
    expect(wakePrefixed.navigatedTo).toBe('/accessibility-settings');
  });
});
