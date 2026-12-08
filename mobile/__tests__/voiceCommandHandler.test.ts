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
});
