import {
  AccessibilitySettings,
  ActionExecutionOutcome,
  FontScaleOption,
  PendingVoiceConfirmation,
  ScreenActionHandlers,
  ScreenId,
  SpeechRateOption,
  SupportedLanguage,
  ThemeMode,
  VoiceCommandResult,
  VoiceConversationContext,
  VoiceIntentType,
  VoiceRouteTarget,
  VoiceTurn,
} from '@/types';
import { localizedText, parseWakeWordUtterance, processVoiceCommand } from './voiceCommandProcessor';
import type { BackendCommandResponse } from './assistantService';

export const ALLOWED_VOICE_ROUTES: readonly VoiceRouteTarget[] = [
  '/onboarding',
  '/login',
  '/register',
  '/dashboard',
  '/voice-assistant',
  '/accessibility-settings',
  '/vision',
  '/document-reader',
  '/work-assistant',
  '/navigation',
  '/conversation-history',
  '/profile',
];

export const SCREEN_TO_ROUTE: Record<ScreenId, VoiceRouteTarget> = {
  onboarding: '/onboarding',
  login: '/login',
  register: '/register',
  dashboard: '/dashboard',
  'voice-assistant': '/voice-assistant',
  'accessibility-settings': '/accessibility-settings',
  vision: '/vision',
  'document-reader': '/document-reader',
  'work-assistant': '/work-assistant',
  navigation: '/navigation',
  'conversation-history': '/conversation-history',
  profile: '/profile',
};

export function isRegisteredRoute(route: string): route is VoiceRouteTarget {
  return (ALLOWED_VOICE_ROUTES as readonly string[]).includes(route);
}

export type ScreenActionKey =
  | 'onboardingNext'
  | 'onboardingPrev'
  | 'onboardingSkip'
  | 'loginGuestDemo'
  | 'startCamera'
  | 'capturePhoto'
  | 'flipCamera'
  | 'closeCamera'
  | 'readTextVision'
  | 'identifyObjectVision'
  | 'analyzeImage'
  | 'readVisionDescription'
  | 'uploadDocument'
  | 'readDocument'
  | 'nextPage'
  | 'prevPage'
  | 'jumpToPage'
  | 'pauseDocument'
  | 'resumeDocument'
  | 'repeatParagraph'
  | 'nextParagraph'
  | 'prevParagraph'
  | 'readHeadings'
  | 'readTables'
  | 'getDocumentInfo'
  | 'summarizeDocument'
  | 'askDocument'
  | 'deleteDocument'
  | 'showTasks'
  | 'createResume'
  | 'draftEmail'
  | 'sendEmail'
  | 'setWorkField'
  | 'readWorkDraft'
  | 'navFindPlace'
  | 'navRepeatNearby'
  | 'navSelectOption'
  | 'navConfirmStart'
  | 'navCancelStart'
  | 'navRepeatInstruction'
  | 'navPause'
  | 'navResume'
  | 'navStop'
  | 'navWhereAmI'
  | 'navHowFar'
  | 'navSimulateStep';

interface PendingScreenAction {
  targetScreen: ScreenId;
  actionKey: ScreenActionKey;
  params?: Record<string, unknown>;
  createdAt: number;
  onComplete?: (outcome: ActionExecutionOutcome) => void;
}

const SCREEN_DEFAULT_DESCRIPTIONS: Record<
  ScreenId,
  { en: string; kn: string; hi: string }
> = {
  onboarding: {
    en: 'You are on VisionMate Onboarding. You can choose English, Kannada, or Hindi, or say: Next, Previous, Skip, or Open settings.',
    kn: 'ನೀವು VisionMate ಪರಿಚಯ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಮುಂದೆ, ಹಿಂದಿನ, ಅಥವಾ ಸ್ಕಿಪ್ ಎಂದು ಹೇಳಿ.',
    hi: 'आप VisionMate परिचय स्क्रीन पर हैं। आप कह सकते हैं: अगला, पिछला, छोड़ें, या सेटिंग्स खोलो।',
  },
  login: {
    en: 'You are on the Sign In screen. You can enter your email and password, or say: Guest demo mode, Open settings, or Switch language.',
    kn: 'ನೀವು ಸೈನ್ ಇನ್ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಗೆಸ್ಟ್ ಡೆಮೊ ಮೋಡ್ ಅಥವಾ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप साइन इन स्क्रीन पर हैं। आप गेस्ट डेमो मोड या सेटिंग्स खोलो कह सकते हैं।',
  },
  register: {
    en: 'You are on Create Account. Enter your name, email, and password, or say: Guest demo mode, or Go back.',
    kn: 'ನೀವು ಖಾತೆ ರಚಿಸುವ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಗೆಸ್ಟ್ ಡೆಮೊ ಮೋಡ್ ಅಥವಾ ಹಿಂದಕ್ಕೆ ಹೋಗಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप खाता बनाने की स्क्रीन पर हैं। आप गेस्ट डेमो मोड या पीछे जाओ कह सकते हैं।',
  },
  dashboard: {
    en: 'You are on the VisionMate Dashboard. You can say: Open AI Vision, Open document assistant, Create my resume, Draft an email, Show my tasks, Open voice assistant, or Open settings.',
    kn: 'ನೀವು VisionMate ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿದ್ದೀರಿ. AI Vision ತೆರೆಯಿರಿ, ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಿರಿ, ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಿರಿ, ಅಥವಾ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप VisionMate डैशबोर्ड पर हैं। आप कह सकते हैं: AI Vision खोलो, डॉक्यूमेंट असिस्टेंट खोलो, वर्क असिस्टेंट खोलो, या सेटिंग्स खोलो।',
  },
  'voice-assistant': {
    en: 'You are on the Voice Assistant screen. Tap the microphone or type a command to navigate screens, add tasks, control settings, or ask questions.',
    kn: 'ನೀವು ಧ್ವನಿ ಸಹಾಯಕ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಪರದೆಗಳನ್ನು ತೆರೆಯಲು ಅಥವಾ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಲು ಮೈಕ್ ಟ್ಯಾಪ್ ಮಾಡಿ.',
    hi: 'आप वॉइस असिस्टेंट स्क्रीन पर हैं। स्क्रीन खोलने या सवाल पूछने के लिए माइक दबाएं।',
  },
  vision: {
    en: 'You are on AI Vision. You can say: Start camera, Analyze this image, Describe my surroundings, Read the image description, or Go back.',
    kn: 'ನೀವು AI ವಿಷನ್ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಕ್ಯಾಮೆರಾ ಪ್ರಾರಂಭಿಸಿ, ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಿ, ಅಥವಾ ಹಿಂದಕ್ಕೆ ಹೋಗಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप AI विज़न स्क्रीन पर हैं। आप कह सकते हैं: कैमरा शुरू करो, चित्र का विश्लेषण करो, या पीछे जाओ।',
  },
  'document-reader': {
    en: 'You are on the Document Assistant screen. You can say: Upload a document, Read my PDF, Summarize this document, Ask a question about my document, Delete document, or Go back.',
    kn: 'ನೀವು ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಡಾಕ್ಯುಮೆಂಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಪಿಡಿಎಫ್ ಓದಿ, ಅಥವಾ ಸಾರಾಂಶ ಓದಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप डॉक्यूमेंट असिस्टेंट स्क्रीन पर हैं। आप कह सकते हैं: दस्तावेज़ अपलोड करो, पीडीएफ पढ़ें, या सारांश सुनाएं।',
  },
  'work-assistant': {
    en: 'You are on the Work Assistant screen. You can say: Show my tasks, Create a new task, Create my resume, Draft an email, Send email, or Go to home.',
    kn: 'ನೀವು ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ನನ್ನ ಕಾರ್ಯಗಳನ್ನು ತೋರಿಸಿ, ರೆಸ್ಯೂಮ್ ಮಾಡಿ, ಅಥವಾ ಇಮೇಲ್ ಬರೆಯಿರಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप वर्क असिस्टेंट स्क्रीन पर हैं। आप कह सकते हैं: मेरे कार्य दिखाओ, रिज़्यूमे बनाओ, या ईमेल ड्राफ्ट करो।',
  },
  navigation: {
    en: 'You are on Smart Voice Navigation. You can say: Take me to the nearest hospital, Find the nearest bus stop, Navigate to my college, Where am I now, Repeat the last direction, Pause navigation, How far is my destination, or Stop navigation.',
    kn: 'ನೀವು ಸ್ಮಾರ್ಟ್ ವಾಯ್ಸ್ ನ್ಯಾವಿಗೇಷನ್ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗೆ ಕರೆದೊಯ್ಯಿರಿ, ನಾನು ಈಗ ಎಲ್ಲಿದ್ದೇನೆ, ಅಥವಾ ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप स्मार्ट वॉइस नेविगेशन स्क्रीन पर हैं। आप कह सकते हैं: नजदीकी अस्पताल ले चलो, मैं अभी कहाँ हूँ, या नेविगेशन बंद करो।',
  },
  'accessibility-settings': {
    en: 'You are on Accessibility Settings. You can say: Enable dark mode, Enable light mode, Enable high contrast, Switch language to Kannada or Hindi, Increase speech volume, or Go back.',
    kn: 'ನೀವು ಪ್ರವೇಶಿಸುವಿಕೆ ಸೆಟ್ಟಿಂಗ್ಸ್ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಡಾರ್ಕ್ ಮೋಡ್, ಲೈಟ್ ಮೋಡ್, ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್, ಅಥವಾ ಭಾಷೆ ಬದಲಾಯಿಸಲು ಹೇಳಿ.',
    hi: 'आप एक्सेसिबिलिटी सेटिंग्स स्क्रीन पर हैं। डार्क मोड, लाइट मोड, हाई कंट्रास्ट, या भाषा बदलने के लिए कहें।',
  },
  'conversation-history': {
    en: 'You are on Conversation History. You can browse past sessions or say: Go to home, Open AI Vision, or Go back.',
    kn: 'ನೀವು ಸಂಭಾಷಣೆ ಇತಿಹಾಸ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಹಿಂದಿನ ಚಾಟ್‌ಗಳನ್ನು ಕೇಳಬಹುದು ಅಥವಾ ಹಿಂದಕ್ಕೆ ಹೋಗಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप बातचीत इतिहास स्क्रीन पर हैं। आप पिछले संदेश सुन सकते हैं या पीछे जाओ कह सकते हैं।',
  },
  profile: {
    en: 'You are on your Profile screen. You can say: Open settings, Open conversation history, Sign out, or Go to home.',
    kn: 'ನೀವು ಪ್ರೊಫೈಲ್ ಪರದೆಯಲ್ಲಿದ್ದೀರಿ. ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ, ಸೈನ್ ಔಟ್ ಆಗಿ, ಅಥವಾ ಮುಖಪುಟಕ್ಕೆ ಹೋಗಿ ಎಂದು ಹೇಳಿ.',
    hi: 'आप प्रोफ़ाइल स्क्रीन पर हैं। आप कह सकते हैं: सेटिंग्स खोलो, लॉग आउट करो, या होम पर जाओ।',
  },
};

/**
 * Coordinates registered live callbacks for mounted screens and dispatches
 * cross-screen deferred voice actions once a target screen mounts.
 */
export class ScreenActionRegistry {
  private handlers = new Map<ScreenId, ScreenActionHandlers>();
  private tokens = new Map<ScreenId, symbol>();
  private pendingAction: PendingScreenAction | null = null;

  register(screenId: ScreenId, screenHandlers: ScreenActionHandlers): () => void {
    const token = Symbol(screenId);
    this.handlers.set(screenId, screenHandlers);
    this.tokens.set(screenId, token);

    const pending = this.pendingAction;
    if (
      pending &&
      pending.targetScreen === screenId &&
      Date.now() - pending.createdAt < 12000
    ) {
      this.pendingAction = null;
      setTimeout(() => {
        this.invokeRegisteredAction(
          screenId,
          pending.actionKey,
          pending.params
        )
          .then((outcome) => {
            pending.onComplete?.(outcome);
          })
          .catch(() => {
            pending.onComplete?.({
              success: false,
              spokenMessage: 'Could not complete that action on the opened screen.',
              errorCode: 'action_failed',
            });
          });
      }, 60);
    }

    return () => {
      if (this.tokens.get(screenId) === token) {
        this.handlers.delete(screenId);
        this.tokens.delete(screenId);
      }
    };
  }

  getHandlers(screenId?: ScreenId): ScreenActionHandlers | undefined {
    if (!screenId) return undefined;
    return this.handlers.get(screenId);
  }

  queueScreenAction(action: Omit<PendingScreenAction, 'createdAt'>): void {
    this.pendingAction = {
      ...action,
      createdAt: Date.now(),
    };
  }

  async invokeRegisteredAction(
    screenId: ScreenId,
    actionKey: ScreenActionKey,
    params?: Record<string, unknown>
  ): Promise<ActionExecutionOutcome> {
    const h = this.handlers.get(screenId);
    if (!h) {
      return {
        success: false,
        spokenMessage: 'That screen feature is not currently active.',
        errorCode: 'action_failed',
      };
    }

    switch (actionKey) {
      case 'onboardingNext':
        return h.onboardingNext
          ? h.onboardingNext()
          : { success: false, spokenMessage: 'Onboarding next unavailable.', errorCode: 'action_failed' };
      case 'onboardingPrev':
        return h.onboardingPrev
          ? h.onboardingPrev()
          : { success: false, spokenMessage: 'Onboarding back unavailable.', errorCode: 'action_failed' };
      case 'onboardingSkip':
        return h.onboardingSkip
          ? h.onboardingSkip()
          : { success: false, spokenMessage: 'Onboarding skip unavailable.', errorCode: 'action_failed' };
      case 'loginGuestDemo':
        return h.loginGuestDemo
          ? h.loginGuestDemo()
          : { success: false, spokenMessage: 'Guest demo login unavailable.', errorCode: 'action_failed' };
      case 'startCamera':
        return h.startCamera
          ? h.startCamera()
          : { success: false, spokenMessage: 'Camera handler unavailable.', errorCode: 'action_failed' };
      case 'capturePhoto':
        return h.capturePhoto
          ? h.capturePhoto()
          : { success: false, spokenMessage: 'Photo capture unavailable.', errorCode: 'action_failed' };
      case 'flipCamera':
        return h.flipCamera
          ? h.flipCamera()
          : { success: false, spokenMessage: 'Camera flip unavailable.', errorCode: 'action_failed' };
      case 'closeCamera':
        return h.closeCamera
          ? h.closeCamera()
          : { success: false, spokenMessage: 'Close camera unavailable.', errorCode: 'action_failed' };
      case 'readTextVision':
        return h.readTextVision
          ? h.readTextVision()
          : { success: false, spokenMessage: 'Text reading mode unavailable.', errorCode: 'action_failed' };
      case 'identifyObjectVision':
        return h.identifyObjectVision
          ? h.identifyObjectVision()
          : { success: false, spokenMessage: 'Object identification unavailable.', errorCode: 'action_failed' };
      case 'analyzeImage':
        return h.analyzeImage
          ? h.analyzeImage()
          : { success: false, spokenMessage: 'Image analysis unavailable.', errorCode: 'action_failed' };
      case 'readVisionDescription':
        return h.readVisionDescription
          ? h.readVisionDescription()
          : { success: false, spokenMessage: 'Description reader unavailable.', errorCode: 'action_failed' };
      case 'uploadDocument':
        return h.uploadDocument
          ? h.uploadDocument()
          : { success: false, spokenMessage: 'Document uploader unavailable.', errorCode: 'action_failed' };
      case 'readDocument':
        return h.readDocument
          ? h.readDocument()
          : { success: false, spokenMessage: 'Document reader unavailable.', errorCode: 'action_failed' };
      case 'nextPage':
        return h.nextPage
          ? h.nextPage()
          : { success: false, spokenMessage: 'Next page navigation unavailable.', errorCode: 'action_failed' };
      case 'prevPage':
        return h.prevPage
          ? h.prevPage()
          : { success: false, spokenMessage: 'Previous page navigation unavailable.', errorCode: 'action_failed' };
      case 'jumpToPage':
        return h.jumpToPage
          ? h.jumpToPage(typeof params?.pageNumber === 'number' ? params.pageNumber : 1)
          : { success: false, spokenMessage: 'Page jump unavailable.', errorCode: 'action_failed' };
      case 'pauseDocument':
        return h.pauseDocument
          ? h.pauseDocument()
          : { success: false, spokenMessage: 'Pause reading unavailable.', errorCode: 'action_failed' };
      case 'resumeDocument':
        return h.resumeDocument
          ? h.resumeDocument()
          : { success: false, spokenMessage: 'Resume reading unavailable.', errorCode: 'action_failed' };
      case 'repeatParagraph':
        return h.repeatParagraph
          ? h.repeatParagraph()
          : { success: false, spokenMessage: 'Paragraph repeat unavailable.', errorCode: 'action_failed' };
      case 'nextParagraph':
        return h.nextParagraph
          ? h.nextParagraph()
          : { success: false, spokenMessage: 'Next paragraph unavailable.', errorCode: 'action_failed' };
      case 'prevParagraph':
        return h.prevParagraph
          ? h.prevParagraph()
          : { success: false, spokenMessage: 'Previous paragraph unavailable.', errorCode: 'action_failed' };
      case 'readHeadings':
        return h.readHeadings
          ? h.readHeadings()
          : { success: false, spokenMessage: 'Heading reader unavailable.', errorCode: 'action_failed' };
      case 'readTables':
        return h.readTables
          ? h.readTables()
          : { success: false, spokenMessage: 'Table reader unavailable.', errorCode: 'action_failed' };
      case 'getDocumentInfo':
        return h.getDocumentInfo
          ? h.getDocumentInfo()
          : { success: false, spokenMessage: 'Document info unavailable.', errorCode: 'action_failed' };
      case 'summarizeDocument':
        return h.summarizeDocument
          ? h.summarizeDocument()
          : { success: false, spokenMessage: 'Document summarizer unavailable.', errorCode: 'action_failed' };
      case 'askDocument':
        return h.askDocument
          ? h.askDocument(typeof params?.question === 'string' ? params.question : undefined)
          : { success: false, spokenMessage: 'Document Q&A unavailable.', errorCode: 'action_failed' };
      case 'deleteDocument':
        return h.deleteDocument
          ? h.deleteDocument()
          : { success: false, spokenMessage: 'Document delete unavailable.', errorCode: 'action_failed' };
      case 'showTasks':
        return h.showTasks
          ? h.showTasks()
          : { success: false, spokenMessage: 'Task list handler unavailable.', errorCode: 'action_failed' };
      case 'createResume':
        return h.createResume
          ? h.createResume()
          : { success: false, spokenMessage: 'Resume builder unavailable.', errorCode: 'action_failed' };
      case 'draftEmail':
        return h.draftEmail
          ? h.draftEmail()
          : { success: false, spokenMessage: 'Email drafter unavailable.', errorCode: 'action_failed' };
      case 'sendEmail':
        return h.sendEmail
          ? h.sendEmail()
          : { success: false, spokenMessage: 'Email confirmation unavailable.', errorCode: 'action_failed' };
      case 'setWorkField':
        return h.setWorkField
          ? h.setWorkField(
              typeof params?.field === 'string' ? params.field : 'purpose',
              typeof params?.value === 'string' ? params.value : ''
            )
          : { success: false, spokenMessage: 'Form field dictation unavailable.', errorCode: 'action_failed' };
      case 'readWorkDraft':
        return h.readWorkDraft
          ? h.readWorkDraft(
              params?.draftType === 'resume' || params?.draftType === 'email'
                ? params.draftType
                : undefined
            )
          : { success: false, spokenMessage: 'Draft reader unavailable.', errorCode: 'action_failed' };
      case 'navFindPlace':
        return h.navFindPlace
          ? h.navFindPlace(typeof params?.query === 'string' ? params.query : undefined)
          : { success: false, spokenMessage: 'Navigation search unavailable.', errorCode: 'action_failed' };
      case 'navRepeatNearby':
        return h.navRepeatNearby
          ? h.navRepeatNearby()
          : { success: false, spokenMessage: 'Repeat nearby places unavailable.', errorCode: 'action_failed' };
      case 'navSelectOption':
        return h.navSelectOption
          ? h.navSelectOption(typeof params?.optionIndex === 'number' ? params.optionIndex : 1)
          : { success: false, spokenMessage: 'Destination selection unavailable.', errorCode: 'action_failed' };
      case 'navConfirmStart':
        return h.navConfirmStart
          ? h.navConfirmStart()
          : { success: false, spokenMessage: 'Navigation start confirmation unavailable.', errorCode: 'action_failed' };
      case 'navCancelStart':
        return h.navCancelStart
          ? h.navCancelStart()
          : { success: false, spokenMessage: 'Navigation start cancellation unavailable.', errorCode: 'action_failed' };
      case 'navRepeatInstruction':
        return h.navRepeatInstruction
          ? h.navRepeatInstruction()
          : { success: false, spokenMessage: 'Repeat direction unavailable.', errorCode: 'action_failed' };
      case 'navPause':
        return h.navPause
          ? h.navPause()
          : { success: false, spokenMessage: 'Pause navigation unavailable.', errorCode: 'action_failed' };
      case 'navResume':
        return h.navResume
          ? h.navResume()
          : { success: false, spokenMessage: 'Resume navigation unavailable.', errorCode: 'action_failed' };
      case 'navStop':
        return h.navStop
          ? h.navStop()
          : { success: false, spokenMessage: 'Stop navigation unavailable.', errorCode: 'action_failed' };
      case 'navWhereAmI':
        return h.navWhereAmI
          ? h.navWhereAmI()
          : { success: false, spokenMessage: 'Location lookup unavailable.', errorCode: 'action_failed' };
      case 'navHowFar':
        return h.navHowFar
          ? h.navHowFar()
          : { success: false, spokenMessage: 'Distance lookup unavailable.', errorCode: 'action_failed' };
      case 'navSimulateStep':
        return h.navSimulateStep
          ? h.navSimulateStep()
          : { success: false, spokenMessage: 'Simulation step unavailable.', errorCode: 'action_failed' };
    }
  }

  getScreenDescription(
    screenId: ScreenId | undefined,
    language: SupportedLanguage
  ): string {
    const h = screenId ? this.handlers.get(screenId) : undefined;
    if (h?.describeScreen) {
      return h.describeScreen();
    }
    const target = screenId ?? 'dashboard';
    return SCREEN_DEFAULT_DESCRIPTIONS[target][language];
  }
}

export const defaultScreenActionRegistry = new ScreenActionRegistry();

export interface VoiceHandlerDependencies {
  navigate: (route: VoiceRouteTarget) => void;
  goBack: () => void;
  canGoBack: () => boolean;
  updateSettings: (patch: Partial<AccessibilitySettings>) => Promise<void>;
  setContinuousListening?: (enabled: boolean) => void;
  createWorkTask: (title: string) => Promise<void>;
  logout: () => Promise<void>;
  parseRemoteCommand?: (params: {
    command: string;
    language: SupportedLanguage;
    conversationId?: string;
    lastIntent?: string;
    currentScreen?: ScreenId;
    hasPendingConfirmation?: boolean;
    accessToken?: string | null;
  }) => Promise<BackendCommandResponse | null>;
  sendChat?: (params: {
    message: string;
    language: SupportedLanguage;
    history: VoiceTurn[];
    conversationId?: string;
    accessToken?: string | null;
  }) => Promise<{ reply: string; conversation_id?: string } | null>;
  registry?: ScreenActionRegistry;
}

export interface HandleVoiceCommandInput {
  rawText: string;
  currentScreen?: ScreenId;
  settings: AccessibilitySettings;
  context: VoiceConversationContext;
  pendingConfirmation: PendingVoiceConfirmation | null;
  history: VoiceTurn[];
  conversationId?: string;
  accessToken?: string | null;
  onDeferredOutcome?: (outcome: ActionExecutionOutcome) => void;
  deps: VoiceHandlerDependencies;
}

export interface HandleVoiceCommandResult {
  intent: VoiceIntentType;
  spokenText: string;
  responseLanguage: SupportedLanguage;
  suggestedRoute?: VoiceRouteTarget;
  navigatedTo?: VoiceRouteTarget;
  conversationId?: string;
  highContrastChangedTo?: boolean;
  pendingConfirmation: PendingVoiceConfirmation | null;
  shouldSpeak: boolean;
  deferredSpeechExpected?: boolean;
  executed: boolean;
}

function mapRemoteToValidatedCommand(
  remote: BackendCommandResponse,
  language: SupportedLanguage
): VoiceCommandResult | null {
  const intent = remote.intent as VoiceIntentType;
  if (!intent || intent === 'general_query') return null;

  const targetRoute =
    remote.target_route && isRegisteredRoute(remote.target_route)
      ? remote.target_route
      : undefined;

  const params = remote.params ?? {};

  switch (intent) {
    case 'go_home':
    case 'open_dashboard':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'navigate', route: '/dashboard' },
        suggestedRoute: '/dashboard',
      };
    case 'go_back':
      return { intent, responseText: remote.response_text, action: { type: 'go_back' } };
    case 'open_voice_assistant':
    case 'open_settings':
    case 'open_history':
    case 'open_profile':
    case 'open_document':
    case 'open_work':
    case 'open_navigation': {
      const route: VoiceRouteTarget =
        targetRoute ??
        (intent === 'open_voice_assistant'
          ? '/voice-assistant'
          : intent === 'open_settings'
            ? '/accessibility-settings'
            : intent === 'open_history'
              ? '/conversation-history'
              : intent === 'open_profile'
                ? '/profile'
                : intent === 'open_document'
                  ? '/document-reader'
                  : intent === 'open_navigation'
                    ? '/navigation'
                    : '/work-assistant');
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'navigate', route },
        suggestedRoute: route,
      };
    }
    case 'nav_find_place':
      return {
        intent,
        responseText: remote.response_text,
        action: {
          type: 'nav_find_place',
          query: typeof params.query === 'string' ? params.query : '',
        },
        suggestedRoute: '/navigation',
      };
    case 'nav_repeat_nearby':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_repeat_nearby' },
        suggestedRoute: '/navigation',
      };
    case 'nav_select_option':
      return {
        intent,
        responseText: remote.response_text,
        action: {
          type: 'nav_select_option',
          optionIndex: typeof params.optionIndex === 'number' ? params.optionIndex : 1,
        },
        suggestedRoute: '/navigation',
      };
    case 'nav_repeat_instruction':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_repeat_instruction' },
        suggestedRoute: '/navigation',
      };
    case 'nav_pause':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_pause' },
        suggestedRoute: '/navigation',
      };
    case 'nav_resume':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_resume' },
        suggestedRoute: '/navigation',
      };
    case 'nav_stop':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_stop' },
        suggestedRoute: '/navigation',
        requiresConfirmation: true,
      };
    case 'nav_where_am_i':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_where_am_i' },
        suggestedRoute: '/navigation',
      };
    case 'nav_how_far':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_how_far' },
        suggestedRoute: '/navigation',
      };
    case 'nav_simulate_step':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'nav_simulate_step' },
        suggestedRoute: '/navigation',
      };
    case 'open_vision':
    case 'vision_start_camera':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_start_camera' },
        suggestedRoute: '/vision',
      };
    case 'vision_capture':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_capture' },
        suggestedRoute: '/vision',
      };
    case 'vision_flip_camera':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_flip_camera' },
        suggestedRoute: '/vision',
      };
    case 'vision_close_camera':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_close_camera' },
        suggestedRoute: '/vision',
      };
    case 'vision_read_text':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_read_text' },
        suggestedRoute: '/vision',
      };
    case 'vision_identify_object':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_identify_object' },
        suggestedRoute: '/vision',
      };
    case 'vision_analyze':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_analyze' },
        suggestedRoute: '/vision',
      };
    case 'vision_read_description':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'vision_read_description' },
        suggestedRoute: '/vision',
      };
    case 'document_upload':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_upload' },
        suggestedRoute: '/document-reader',
      };
    case 'document_read':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_read' },
        suggestedRoute: '/document-reader',
      };
    case 'document_next_page':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_next_page' },
        suggestedRoute: '/document-reader',
      };
    case 'document_prev_page':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_prev_page' },
        suggestedRoute: '/document-reader',
      };
    case 'document_jump_page':
      return {
        intent,
        responseText: remote.response_text,
        action: {
          type: 'document_jump_page',
          pageNumber: typeof params.pageNumber === 'number' ? params.pageNumber : 1,
        },
        suggestedRoute: '/document-reader',
      };
    case 'document_pause':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_pause' },
        suggestedRoute: '/document-reader',
      };
    case 'document_resume':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_resume' },
        suggestedRoute: '/document-reader',
      };
    case 'document_repeat_paragraph':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_repeat_paragraph' },
        suggestedRoute: '/document-reader',
      };
    case 'document_next_paragraph':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_next_paragraph' },
        suggestedRoute: '/document-reader',
      };
    case 'document_prev_paragraph':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_prev_paragraph' },
        suggestedRoute: '/document-reader',
      };
    case 'document_read_headings':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_read_headings' },
        suggestedRoute: '/document-reader',
      };
    case 'document_read_tables':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_read_tables' },
        suggestedRoute: '/document-reader',
      };
    case 'document_info':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_info' },
        suggestedRoute: '/document-reader',
      };
    case 'document_summarize':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_summarize' },
        suggestedRoute: '/document-reader',
      };
    case 'document_ask':
      return {
        intent,
        responseText: remote.response_text,
        action: {
          type: 'document_ask',
          question: typeof params.question === 'string' ? params.question : undefined,
        },
        suggestedRoute: '/document-reader',
      };
    case 'document_delete':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'document_delete' },
        suggestedRoute: '/document-reader',
        requiresConfirmation: true,
      };
    case 'work_create_resume':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'work_create_resume' },
        suggestedRoute: '/work-assistant',
      };
    case 'work_draft_email':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'work_draft_email' },
        suggestedRoute: '/work-assistant',
      };
    case 'work_send_email':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'work_send_email' },
        suggestedRoute: '/work-assistant',
        requiresConfirmation: true,
      };
    case 'work_show_tasks':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'work_show_tasks' },
        suggestedRoute: '/work-assistant',
      };
    case 'work_create_task': {
      const title = typeof params.title === 'string' ? params.title.trim() : '';
      return title
        ? {
            intent: 'create_task',
            responseText: remote.response_text,
            action: { type: 'create_task', title },
            suggestedRoute: '/work-assistant',
          }
        : {
            intent: 'work_create_task',
            responseText: remote.response_text,
            action: { type: 'navigate', route: '/work-assistant' },
            suggestedRoute: '/work-assistant',
          };
    }
    case 'set_theme_mode': {
      const mode: ThemeMode = params.themeMode === 'light' ? 'light' : 'dark';
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'set_theme_mode', themeMode: mode },
      };
    }
    case 'change_language': {
      const targetLang = params.language;
      if (targetLang === 'en' || targetLang === 'kn' || targetLang === 'hi') {
        return {
          intent,
          responseText: remote.response_text,
          action: { type: 'set_language', language: targetLang },
        };
      }
      return null;
    }
    case 'toggle_high_contrast':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'set_high_contrast', enabled: Boolean(params.enabled ?? true) },
      };
    case 'toggle_continuous_listening':
      return {
        intent,
        responseText: remote.response_text,
        action: {
          type: 'set_continuous_listening',
          enabled: Boolean(params.enabled ?? true),
        },
      };
    case 'toggle_wake_word':
      return {
        intent,
        responseText: remote.response_text,
        action: {
          type: 'set_wake_word',
          enabled: Boolean(params.enabled ?? true),
        },
      };
    case 'explain_current_screen':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'explain_current_screen' },
      };
    case 'logout':
      return {
        intent,
        responseText: remote.response_text,
        action: { type: 'logout' },
        suggestedRoute: '/profile',
        requiresConfirmation: true,
      };
    case 'help':
    case 'stop_speaking':
    case 'follow_up_repeat':
      return {
        intent,
        responseText: remote.response_text || localizedText(language, 'Done.', 'ಮುಗಿದಿದೆ.', 'पूरा हुआ।'),
        action:
          intent === 'stop_speaking'
            ? { type: 'stop_speaking' }
            : intent === 'follow_up_repeat'
              ? { type: 'repeat_last' }
              : undefined,
      };
    default:
      return null;
  }
}

/**
 * Centralized VoiceCommandHandler:
 * Converts speech -> structured intent -> validates permissions/state -> executes
 * registered screen or settings action -> navigates -> returns spoken feedback.
 */
export async function handleVoiceCommand(
  input: HandleVoiceCommandInput
): Promise<HandleVoiceCommandResult> {
  const {
    rawText,
    currentScreen,
    settings,
    context,
    pendingConfirmation,
    history,
    conversationId,
    accessToken,
    onDeferredOutcome,
    deps,
  } = input;

  const registry = deps.registry ?? defaultScreenActionRegistry;
  const rawTrimmed = rawText.trim();
  const wakePrefix = parseWakeWordUtterance(rawTrimmed);
  const cleaned =
    wakePrefix.detected && wakePrefix.remainingCommand
      ? wakePrefix.remainingCommand
      : rawTrimmed;
  const hasAnyPendingConfirmation = Boolean(
    pendingConfirmation ||
      (currentScreen === 'navigation' &&
        registry.getHandlers('navigation')?.navHasPendingStart?.())
  );

  let command = processVoiceCommand(
    cleaned,
    settings.language,
    settings.fontScale,
    {
      ...context,
      currentScreen,
      hasPendingConfirmation: hasAnyPendingConfirmation,
    },
    settings.speechVolume ?? 0.85,
    settings.speechRate
  );

  let activeConversationId = conversationId;

  // Try backend NLU classifier if local rule returned general_query
  if (command.intent === 'general_query' && deps.parseRemoteCommand) {
    try {
      const remote = await deps.parseRemoteCommand({
        command: cleaned,
        language: settings.language,
        conversationId,
        lastIntent: context.lastIntent,
        currentScreen,
        hasPendingConfirmation: hasAnyPendingConfirmation,
        accessToken,
      });
      if (remote) {
        if (remote.conversation_id) {
          activeConversationId = remote.conversation_id;
        }
        const validated = mapRemoteToValidatedCommand(remote, settings.language);
        if (validated) {
          command = validated;
        }
      }
    } catch {
      // Offline / unreachable backend: keep local fallback cleanly
    }
  }

  let nextPendingConfirmation: PendingVoiceConfirmation | null = pendingConfirmation;
  const responseLanguage = settings.language;

  // Handle pending confirmation responses ("Yes" / "No")
  if (command.intent === 'confirm_action') {
    if (!pendingConfirmation) {
      return {
        intent: 'confirm_action',
        spokenText: localizedText(
          responseLanguage,
          'There is no pending action waiting for confirmation.',
          'ದೃಢೀಕರಣಕ್ಕಾಗಿ ಯಾವುದೇ ಕ್ರಿಯೆ ಬಾಕಿ ಇಲ್ಲ.',
          'पुष्टि के लिए कोई कार्रवाई लंबित नहीं है।'
        ),
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: false,
      };
    }

    const toExecute = pendingConfirmation;
    try {
      const outcome = await toExecute.confirm();
      return {
        intent: toExecute.intent,
        spokenText: outcome.spokenMessage,
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: outcome.success,
      };
    } catch {
      return {
        intent: toExecute.intent,
        spokenText: localizedText(
          responseLanguage,
          'Unable to complete the confirmed action.',
          'ದೃಢೀಕರಿಸಿದ ಕ್ರಿಯೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'पुष्टि की गई कार्रवाई पूरी नहीं हो सकी।'
        ),
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: false,
      };
    }
  }

  if (command.intent === 'cancel_action') {
    if (
      !pendingConfirmation &&
      currentScreen === 'navigation' &&
      registry.getHandlers('navigation')?.navHasPendingStart?.()
    ) {
      try {
        const outcome = await registry.invokeRegisteredAction('navigation', 'navCancelStart');
        return {
          intent: 'cancel_action',
          spokenText: outcome.spokenMessage,
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: !outcome.alreadySpoken,
          executed: outcome.success,
        };
      } catch {
        // Fallback to standard cancellation message below
      }
    }
    const cancelMsg =
      pendingConfirmation?.cancelMessage ??
      localizedText(
        responseLanguage,
        'Action cancelled.',
        'ಕ್ರಿಯೆಯನ್ನು ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
        'कार्रवाई रद्द कर दी गई है।'
      );
    return {
      intent: 'cancel_action',
      spokenText: cancelMsg,
      responseLanguage,
      conversationId: activeConversationId,
      pendingConfirmation: null,
      shouldSpeak: true,
      executed: true,
    };
  }

  // Any new non-confirm command clears stale confirmations
  nextPendingConfirmation = null;

  // Helper to run an action immediately if on target screen, or navigate & defer execution
  const runOrDeferScreenAction = async (
    targetScreen: ScreenId,
    actionKey: ScreenActionKey,
    fallbackNavigateText: string,
    params?: Record<string, unknown>
  ): Promise<HandleVoiceCommandResult> => {
    const targetRoute = SCREEN_TO_ROUTE[targetScreen];
    if (currentScreen === targetScreen && registry.getHandlers(targetScreen)) {
      const outcome = await registry.invokeRegisteredAction(
        targetScreen,
        actionKey,
        params
      );
      return {
        intent: command.intent,
        spokenText: outcome.spokenMessage,
        responseLanguage,
        suggestedRoute: targetRoute,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: !outcome.alreadySpoken,
        executed: outcome.success,
      };
    }

    registry.queueScreenAction({
      targetScreen,
      actionKey,
      params,
      onComplete: onDeferredOutcome,
    });
    deps.navigate(targetRoute);
    return {
      intent: command.intent,
      spokenText: fallbackNavigateText,
      responseLanguage,
      suggestedRoute: targetRoute,
      navigatedTo: targetRoute,
      conversationId: activeConversationId,
      pendingConfirmation: null,
      shouldSpeak: !onDeferredOutcome,
      deferredSpeechExpected: Boolean(onDeferredOutcome),
      executed: true,
    };
  };

  // Dispatch registered action
  switch (command.action?.type) {
    case 'stop_speaking':
      return {
        intent: 'stop_speaking',
        spokenText: command.responseText,
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: false,
        executed: true,
      };

    case 'repeat_last':
      return {
        intent: 'follow_up_repeat',
        spokenText: command.responseText,
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: true,
      };

    case 'explain_current_screen': {
      const description = registry.getScreenDescription(
        currentScreen,
        responseLanguage
      );
      return {
        intent: 'explain_current_screen',
        spokenText: description,
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: true,
      };
    }

    case 'go_back': {
      if (deps.canGoBack()) {
        deps.goBack();
        return {
          intent: 'go_back',
          spokenText: command.responseText,
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      }
      deps.navigate('/dashboard');
      return {
        intent: 'go_back',
        spokenText: localizedText(
          responseLanguage,
          'Returning to the Dashboard.',
          'ಮುಖ್ಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಲಾಗುತ್ತಿದೆ.',
          'डैशबोर्ड पर वापस जा रहे हैं।'
        ),
        responseLanguage,
        navigatedTo: '/dashboard',
        suggestedRoute: '/dashboard',
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: true,
      };
    }

    case 'navigate': {
      const route = command.action.route;
      if (!isRegisteredRoute(route)) {
        return {
          intent: 'general_query',
          spokenText: localizedText(
            responseLanguage,
            'That screen route is not registered in VisionMate.',
            'ಈ ಪರದೆ VisionMate ನಲ್ಲಿ ನೋಂದಾಯಿಸಲಾಗಿಲ್ಲ.',
            'यह स्क्रीन VisionMate में उपलब्ध नहीं है।'
          ),
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }

      // Opening AI Vision activates camera automatically when permission is available
      if (route === '/vision') {
        return runOrDeferScreenAction(
          'vision',
          'startCamera',
          localizedText(
            responseLanguage,
            'AI Vision is ready. You can describe an image.',
            'AI ವಿಷನ್ ಸಿದ್ಧವಾಗಿದೆ. ನೀವು ಚಿತ್ರವನ್ನು ವಿವರಿಸಬಹುದು.',
            'AI विज़न तैयार है। आप किसी चित्र का विवरण सुन सकते हैं।'
          )
        );
      }

      if (SCREEN_TO_ROUTE[currentScreen as ScreenId] !== route) {
        deps.navigate(route);
      }

      return {
        intent: command.intent,
        spokenText: command.responseText,
        responseLanguage,
        suggestedRoute: route,
        navigatedTo: route,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: true,
      };
    }

    case 'vision_start_camera':
      return runOrDeferScreenAction(
        'vision',
        'startCamera',
        command.responseText
      );

    case 'vision_capture':
      return runOrDeferScreenAction(
        'vision',
        'capturePhoto',
        command.responseText
      );

    case 'vision_flip_camera':
      return runOrDeferScreenAction(
        'vision',
        'flipCamera',
        command.responseText
      );

    case 'vision_close_camera':
      return runOrDeferScreenAction(
        'vision',
        'closeCamera',
        command.responseText
      );

    case 'vision_read_text':
      return runOrDeferScreenAction(
        'vision',
        'readTextVision',
        command.responseText
      );

    case 'vision_identify_object':
      return runOrDeferScreenAction(
        'vision',
        'identifyObjectVision',
        command.responseText
      );

    case 'vision_analyze':
      return runOrDeferScreenAction(
        'vision',
        'analyzeImage',
        command.responseText
      );

    case 'vision_read_description':
      return runOrDeferScreenAction(
        'vision',
        'readVisionDescription',
        command.responseText
      );

    case 'onboarding_next':
      return runOrDeferScreenAction(
        'onboarding',
        'onboardingNext',
        command.responseText
      );

    case 'onboarding_prev':
      return runOrDeferScreenAction(
        'onboarding',
        'onboardingPrev',
        command.responseText
      );

    case 'onboarding_skip':
      return runOrDeferScreenAction(
        'onboarding',
        'onboardingSkip',
        command.responseText
      );

    case 'auth_guest_demo':
      return runOrDeferScreenAction(
        currentScreen === 'register' ? 'register' : 'login',
        'loginGuestDemo',
        command.responseText
      );

    case 'document_upload':
      return runOrDeferScreenAction(
        'document-reader',
        'uploadDocument',
        command.responseText
      );

    case 'document_read':
      return runOrDeferScreenAction(
        'document-reader',
        'readDocument',
        command.responseText
      );

    case 'document_next_page':
      return runOrDeferScreenAction(
        'document-reader',
        'nextPage',
        command.responseText
      );

    case 'document_prev_page':
      return runOrDeferScreenAction(
        'document-reader',
        'prevPage',
        command.responseText
      );

    case 'document_jump_page':
      return runOrDeferScreenAction(
        'document-reader',
        'jumpToPage',
        command.responseText,
        { pageNumber: command.action.pageNumber }
      );

    case 'document_pause':
      return runOrDeferScreenAction(
        'document-reader',
        'pauseDocument',
        command.responseText
      );

    case 'document_resume':
      return runOrDeferScreenAction(
        'document-reader',
        'resumeDocument',
        command.responseText
      );

    case 'document_repeat_paragraph':
      return runOrDeferScreenAction(
        'document-reader',
        'repeatParagraph',
        command.responseText
      );

    case 'document_next_paragraph':
      return runOrDeferScreenAction(
        'document-reader',
        'nextParagraph',
        command.responseText
      );

    case 'document_prev_paragraph':
      return runOrDeferScreenAction(
        'document-reader',
        'prevParagraph',
        command.responseText
      );

    case 'document_read_headings':
      return runOrDeferScreenAction(
        'document-reader',
        'readHeadings',
        command.responseText
      );

    case 'document_read_tables':
      return runOrDeferScreenAction(
        'document-reader',
        'readTables',
        command.responseText
      );

    case 'document_info':
      return runOrDeferScreenAction(
        'document-reader',
        'getDocumentInfo',
        command.responseText
      );

    case 'document_summarize':
      return runOrDeferScreenAction(
        'document-reader',
        'summarizeDocument',
        command.responseText
      );

    case 'document_ask':
      return runOrDeferScreenAction(
        'document-reader',
        'askDocument',
        command.responseText,
        { question: command.action.question }
      );

    case 'document_delete': {
      const docHandlers = registry.getHandlers('document-reader');
      if (docHandlers?.hasActiveDocument && !docHandlers.hasActiveDocument()) {
        return {
          intent: 'document_delete',
          spokenText: localizedText(
            responseLanguage,
            'Please select a document first. There is no active document to delete.',
            'ದಯವಿಟ್ಟು ಮೊದಲು ಡಾಕ್ಯುಮೆಂಟ್ ಆಯ್ಕೆಮಾಡಿ.',
            'कृपया पहले एक दस्तावेज़ चुनें। हटाने के लिए कोई दस्तावेज़ नहीं है।'
          ),
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
      if (currentScreen !== 'document-reader') {
        deps.navigate('/document-reader');
      }
      const confirmPrompt = localizedText(
        responseLanguage,
        'Are you sure you want to delete the current document? Say yes to confirm or no to cancel.',
        'ಪ್ರಸ್ತುತ ಡಾಕ್ಯುಮೆಂಟ್ ಅನ್ನು ಅಳಿಸಲು ನೀವು ಖಚಿತವಾಗಿ ಬಯಸುವಿರಾ? ಹೌದು ಅಥವಾ ಬೇಡ ಎಂದು ಹೇಳಿ.',
        'क्या आप वाकई वर्तमान दस्तावेज़ हटाना चाहते हैं? पुष्टि के लिए हाँ या रद्द करने के लिए नहीं कहें।'
      );
      return {
        intent: 'document_delete',
        spokenText: confirmPrompt,
        responseLanguage,
        suggestedRoute: '/document-reader',
        navigatedTo: currentScreen !== 'document-reader' ? '/document-reader' : undefined,
        conversationId: activeConversationId,
        pendingConfirmation: {
          intent: 'document_delete',
          promptMessage: confirmPrompt,
          cancelMessage: localizedText(
            responseLanguage,
            'Document kept safely.',
            'ಡಾಕ್ಯುಮೆಂಟ್ ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಲ್ಪಟ್ಟಿದೆ.',
            'दस्तावेज़ सुरक्षित रखा गया है।'
          ),
          confirm: () =>
            registry.invokeRegisteredAction('document-reader', 'deleteDocument'),
        },
        shouldSpeak: true,
        executed: true,
      };
    }

    case 'work_create_resume':
      return runOrDeferScreenAction(
        'work-assistant',
        'createResume',
        command.responseText
      );

    case 'work_draft_email':
      return runOrDeferScreenAction(
        'work-assistant',
        'draftEmail',
        command.responseText
      );

    case 'work_show_tasks':
      return runOrDeferScreenAction(
        'work-assistant',
        'showTasks',
        command.responseText
      );

    case 'work_set_field':
      return runOrDeferScreenAction(
        'work-assistant',
        'setWorkField',
        command.responseText,
        { field: command.action.field, value: command.action.value }
      );

    case 'work_read_draft':
      return runOrDeferScreenAction(
        'work-assistant',
        'readWorkDraft',
        command.responseText,
        { draftType: command.action.draftType }
      );

    case 'nav_find_place':
      return runOrDeferScreenAction(
        'navigation',
        'navFindPlace',
        command.responseText,
        { query: command.action.query }
      );

    case 'nav_repeat_nearby':
      return runOrDeferScreenAction(
        'navigation',
        'navRepeatNearby',
        command.responseText
      );

    case 'nav_select_option': {
      if (currentScreen !== 'navigation') {
        deps.navigate('/navigation');
      }
      const outcome = await registry.invokeRegisteredAction(
        'navigation',
        'navSelectOption',
        { optionIndex: command.action.optionIndex }
      );
      return {
        intent: 'nav_select_option',
        spokenText: outcome.spokenMessage,
        responseLanguage,
        suggestedRoute: '/navigation',
        navigatedTo: currentScreen !== 'navigation' ? '/navigation' : undefined,
        conversationId: activeConversationId,
        pendingConfirmation: outcome.success
          ? {
              intent: 'nav_select_option',
              promptMessage: outcome.spokenMessage,
              cancelMessage: localizedText(
                responseLanguage,
                'Navigation start cancelled.',
                'ನ್ಯಾವಿಗೇಷನ್ ಪ್ರಾರಂಭ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
                'नेविगेशन शुरू करना रद्द कर दिया गया है।'
              ),
              confirm: () =>
                registry.invokeRegisteredAction('navigation', 'navConfirmStart'),
            }
          : null,
        shouldSpeak: !outcome.alreadySpoken,
        executed: outcome.success,
      };
    }

    case 'nav_repeat_instruction':
      return runOrDeferScreenAction(
        'navigation',
        'navRepeatInstruction',
        command.responseText
      );

    case 'nav_pause':
      return runOrDeferScreenAction(
        'navigation',
        'navPause',
        command.responseText
      );

    case 'nav_resume':
      return runOrDeferScreenAction(
        'navigation',
        'navResume',
        command.responseText
      );

    case 'nav_where_am_i':
      return runOrDeferScreenAction(
        'navigation',
        'navWhereAmI',
        command.responseText
      );

    case 'nav_how_far':
      return runOrDeferScreenAction(
        'navigation',
        'navHowFar',
        command.responseText
      );

    case 'nav_simulate_step':
      return runOrDeferScreenAction(
        'navigation',
        'navSimulateStep',
        command.responseText
      );

    case 'nav_stop': {
      const navHandlers = registry.getHandlers('navigation');
      if (navHandlers?.navHasActiveRoute && !navHandlers.navHasActiveRoute()) {
        return {
          intent: 'nav_stop',
          spokenText: localizedText(
            responseLanguage,
            'No walking navigation is currently active.',
            'ಪ್ರಸ್ತುತ ಯಾವುದೇ ನ್ಯಾವಿಗೇಷನ್ ಚಾಲ್ತಿಯಲ್ಲಿಲ್ಲ.',
            'अभी कोई पैदल नेविगेशन सक्रिय नहीं है।'
          ),
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
      if (currentScreen !== 'navigation') {
        deps.navigate('/navigation');
      }
      const stopPrompt = localizedText(
        responseLanguage,
        'Are you sure you want to stop active navigation? Say yes to confirm or no to continue.',
        'ನೀವು ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಲು ಖಚಿತವಾಗಿ ಬಯಸುವಿರಾ? ಹೌದು ಅಥವಾ ಬೇಡ ಎಂದು ಹೇಳಿ.',
        'क्या आप वाकई सक्रिय नेविगेशन रोकना चाहते हैं? हाँ या नहीं कहें।'
      );
      return {
        intent: 'nav_stop',
        spokenText: stopPrompt,
        responseLanguage,
        suggestedRoute: '/navigation',
        navigatedTo: currentScreen !== 'navigation' ? '/navigation' : undefined,
        conversationId: activeConversationId,
        pendingConfirmation: {
          intent: 'nav_stop',
          promptMessage: stopPrompt,
          cancelMessage: localizedText(
            responseLanguage,
            'Continuing walking navigation.',
            'ನ್ಯಾವಿಗೇಷನ್ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ.',
            'पैदल नेविगेशन जारी है।'
          ),
          confirm: () => registry.invokeRegisteredAction('navigation', 'navStop'),
        },
        shouldSpeak: true,
        executed: true,
      };
    }

    case 'work_send_email': {
      const workHandlers = registry.getHandlers('work-assistant');
      if (workHandlers?.hasEmailDraft && !workHandlers.hasEmailDraft()) {
        if (currentScreen !== 'work-assistant') {
          registry.queueScreenAction({
            targetScreen: 'work-assistant',
            actionKey: 'draftEmail',
            onComplete: onDeferredOutcome,
          });
          deps.navigate('/work-assistant');
        }
        return {
          intent: 'work_send_email',
          spokenText: localizedText(
            responseLanguage,
            'No email draft is ready yet. Please draft an email first.',
            'ಇನ್ನೂ ಯಾವುದೇ ಇಮೇಲ್ ಕರಡು ಸಿದ್ಧವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೊದಲು ಇಮೇಲ್ ಬರೆಯಿರಿ.',
            'अभी कोई ईमेल ड्राफ्ट तैयार नहीं है। कृपया पहले ईमेल ड्राफ्ट करें।'
          ),
          responseLanguage,
          suggestedRoute: '/work-assistant',
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
      if (currentScreen !== 'work-assistant') {
        deps.navigate('/work-assistant');
      }
      const sendPrompt = localizedText(
        responseLanguage,
        'VisionMate never sends emails automatically. Say yes to open your email app with this draft, or say no to cancel.',
        'VisionMate ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಇಮೇಲ್ ಕಳುಹಿಸುವುದಿಲ್ಲ. ನಿಮ್ಮ ಇಮೇಲ್ ಆಪ್ ತೆರೆಯಲು ಹೌದು ಅಥವಾ ರದ್ದುಗೊಳಿಸಲು ಬೇಡ ಎಂದು ಹೇಳಿ.',
        'VisionMate अपने आप ईमेल नहीं भेजता। अपना ईमेल ऐप खोलने के लिए हाँ कहें या रद्द करने के लिए नहीं कहें।'
      );
      return {
        intent: 'work_send_email',
        spokenText: sendPrompt,
        responseLanguage,
        suggestedRoute: '/work-assistant',
        navigatedTo: currentScreen !== 'work-assistant' ? '/work-assistant' : undefined,
        conversationId: activeConversationId,
        pendingConfirmation: {
          intent: 'work_send_email',
          promptMessage: sendPrompt,
          cancelMessage: localizedText(
            responseLanguage,
            'Email kept as draft.',
            'ಇಮೇಲ್ ಕರಡನ್ನು ಉಳಿಸಲಾಗಿದೆ.',
            'ईमेल ड्राफ्ट के रूप में सुरक्षित है।'
          ),
          confirm: () =>
            registry.invokeRegisteredAction('work-assistant', 'sendEmail'),
        },
        shouldSpeak: true,
        executed: true,
      };
    }

    case 'create_task': {
      try {
        await deps.createWorkTask(command.action.title);
        return {
          intent: 'create_task',
          spokenText: command.responseText,
          responseLanguage,
          suggestedRoute: '/work-assistant',
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'create_task',
          spokenText: localizedText(
            responseLanguage,
            'Could not save that task. Please check your connection and try again.',
            'ಆ ಕಾರ್ಯವನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'यह कार्य सहेजा नहीं जा सका। कृपया फिर से प्रयास करें।'
          ),
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'set_language': {
      try {
        await deps.updateSettings({ language: command.action.language });
        return {
          intent: 'change_language',
          spokenText: command.responseText,
          responseLanguage: command.action.language,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'change_language',
          spokenText: 'Failed to update language preference.',
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'set_theme_mode': {
      try {
        await deps.updateSettings({ themeMode: command.action.themeMode });
        return {
          intent: 'set_theme_mode',
          spokenText: command.responseText,
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'set_theme_mode',
          spokenText: 'Failed to update display theme.',
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'set_high_contrast': {
      try {
        await deps.updateSettings({ highContrast: command.action.enabled });
        return {
          intent: 'toggle_high_contrast',
          spokenText: command.responseText,
          responseLanguage,
          highContrastChangedTo: command.action.enabled,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'toggle_high_contrast',
          spokenText: 'Failed to change high contrast mode.',
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'set_font_scale': {
      try {
        await deps.updateSettings({
          fontScale: command.action.fontScale as FontScaleOption,
        });
        return {
          intent: 'change_font_size',
          spokenText: command.responseText,
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'change_font_size',
          spokenText: 'Failed to update text size.',
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'set_speech_rate': {
      try {
        await deps.updateSettings({
          speechRate: command.action.speechRate as SpeechRateOption,
        });
        return {
          intent: 'change_speech_rate',
          spokenText: command.responseText,
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'change_speech_rate',
          spokenText: 'Failed to update speech speed.',
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'set_speech_volume': {
      try {
        await deps.updateSettings({ speechVolume: command.action.volume });
        return {
          intent: 'change_speech_volume',
          spokenText: command.responseText,
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'change_speech_volume',
          spokenText: 'Failed to update speech volume.',
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'set_continuous_listening': {
      if (!deps.setContinuousListening) {
        return {
          intent: 'toggle_continuous_listening',
          spokenText: localizedText(
            responseLanguage,
            'Hands-free continuous listening control is not available here.',
            'ನಿರಂತರ ಆಲಿಸುವಿಕೆ ನಿಯಂತ್ರಣ ಇಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ.',
            'निरंतर सुनने का नियंत्रण यहाँ उपलब्ध नहीं है।'
          ),
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
      deps.setContinuousListening(command.action.enabled);
      return {
        intent: 'toggle_continuous_listening',
        spokenText: command.responseText,
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: true,
      };
    }

    case 'set_wake_word': {
      try {
        await deps.updateSettings({ wakeWordEnabled: command.action.enabled });
        return {
          intent: 'toggle_wake_word',
          spokenText: command.responseText,
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: true,
        };
      } catch {
        return {
          intent: 'toggle_wake_word',
          spokenText: 'Failed to update wake word setting.',
          responseLanguage,
          conversationId: activeConversationId,
          pendingConfirmation: null,
          shouldSpeak: true,
          executed: false,
        };
      }
    }

    case 'logout': {
      const logoutPrompt = localizedText(
        responseLanguage,
        'Are you sure you want to sign out of VisionMate? Say yes to confirm or no to cancel.',
        'ನೀವು VisionMate ನಿಂದ ಸೈನ್ ಔಟ್ ಆಗಲು ಖಚಿತವಾಗಿದ್ದೀರಾ? ದೃಢೀಕರಿಸಲು ಹೌದು ಅಥವಾ ರದ್ದುಗೊಳಿಸಲು ಬೇಡ ಎಂದು ಹೇಳಿ.',
        'क्या आप वाकई VisionMate से साइन आउट करना चाहते हैं? पुष्टि के लिए हाँ या रद्द करने के लिए नहीं कहें।'
      );
      return {
        intent: 'logout',
        spokenText: logoutPrompt,
        responseLanguage,
        conversationId: activeConversationId,
        pendingConfirmation: {
          intent: 'logout',
          promptMessage: logoutPrompt,
          cancelMessage: localizedText(
            responseLanguage,
            'Sign out cancelled. You remain signed in.',
            'ಸೈನ್ ಔಟ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
            'साइन आउट रद्द कर दिया गया। आप लॉग इन हैं।'
          ),
          confirm: async () => {
            await deps.logout();
            return {
              success: true,
              spokenMessage: localizedText(
                responseLanguage,
                'You have been signed out.',
                'ನೀವು ಸೈನ್ ಔಟ್ ಆಗಿದ್ದೀರಿ.',
                'आप साइन आउट हो गए हैं।'
              ),
            };
          },
        },
        shouldSpeak: true,
        executed: true,
      };
    }

    default: {
      // help, tell_time_date, or general_query
      let finalResponse = command.responseText;
      if (command.intent === 'general_query' && deps.sendChat) {
        try {
          const remoteChat = await deps.sendChat({
            message: cleaned,
            language: responseLanguage,
            history,
            conversationId: activeConversationId,
            accessToken,
          });
          if (remoteChat?.reply) {
            finalResponse = remoteChat.reply;
            if (remoteChat.conversation_id) {
              activeConversationId = remoteChat.conversation_id;
            }
          }
        } catch {
          // Keep informative unrecognized-command fallback
        }
      }

      return {
        intent: command.intent,
        spokenText: finalResponse,
        responseLanguage,
        suggestedRoute: command.suggestedRoute,
        conversationId: activeConversationId,
        pendingConfirmation: null,
        shouldSpeak: true,
        executed: command.intent !== 'general_query',
      };
    }
  }
}
