import { Platform } from 'react-native';
import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { SUPPORTED_LANGUAGES } from '@/constants';
import {
  SupportedLanguage,
  VoiceEngineMode,
  VoicePermissionStatus,
} from '@/types';

interface NativeSpeechRecognitionModule {
  start: (options: {
    lang: string;
    interimResults?: boolean;
    continuous?: boolean;
    maxAlternatives?: number;
  }) => void;
  stop: () => void;
  abort: () => void;
  requestPermissionsAsync: () => Promise<{
    granted: boolean;
    canAskAgain?: boolean;
    status: string;
  }>;
  getPermissionsAsync: () => Promise<{
    granted: boolean;
    canAskAgain?: boolean;
    status: string;
  }>;
  addListener: (
    eventName: string,
    listener: (payload: unknown) => void
  ) => { remove: () => void };
}

interface WebSpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string; message?: string }) => void) | null;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{
          isFinal: boolean;
          0?: { transcript?: string };
        }>;
      }) => void)
    | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type WebSpeechConstructor = new () => WebSpeechRecognitionInstance;

export interface VoiceRecognitionCallbacks {
  onStart?: () => void;
  onPartialResult?: (transcript: string) => void;
  onFinalResult?: (transcript: string) => void;
  onEnd?: () => void;
  onError?: (friendlyMessage: string, code?: string) => void;
}

export interface ActiveVoiceSession {
  stop: () => void;
  abort: () => void;
}

function getWebSpeechConstructor(): WebSpeechConstructor | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: WebSpeechConstructor;
    webkitSpeechRecognition?: WebSpeechConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function getOptionalSpeechRecognitionModule(): NativeSpeechRecognitionModule | null {
  if (Platform.OS === 'web') return null;
  return requireOptionalNativeModule<NativeSpeechRecognitionModule>(
    'ExpoSpeechRecognition'
  );
}

/**
 * Determines which speech-to-text engine is available on the current runtime.
 */
export function detectVoiceEngine(): VoiceEngineMode {
  if (Platform.OS === 'web') {
    return getWebSpeechConstructor() ? 'web-speech' : 'unavailable-browser';
  }
  const nativeMod = getOptionalSpeechRecognitionModule();
  if (nativeMod) {
    return 'native';
  }
  if (isRunningInExpoGo()) {
    return 'unavailable-expo-go';
  }
  return 'unavailable-expo-go';
}

export function mapSpeechErrorToMessage(code?: string, rawMessage?: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone or speech recognition permission was denied. Please allow microphone access in your device or browser settings and try again.';
    case 'no-speech':
    case 'speech-timeout':
      return 'No speech was detected. Please speak clearly closer to the microphone and try again.';
    case 'audio-capture':
      return 'No active microphone was found or another app is using the microphone.';
    case 'network':
      return 'A network error interrupted speech recognition. Check your internet connection or use typed commands below.';
    case 'language-not-supported':
      return 'The selected language is not supported by this device speech recognizer. Try switching to English or typing your command.';
    case 'busy':
      return 'Speech recognition is currently busy. Wait a moment and try again.';
    case 'aborted':
      return 'Listening was cancelled.';
    default:
      return rawMessage || 'Could not complete speech recognition. Please try again.';
  }
}

/**
 * Checks current microphone permission without prompting the user.
 */
export async function checkMicrophonePermission(): Promise<VoicePermissionStatus> {
  if (Platform.OS === 'web') {
    if (
      typeof window !== 'undefined' &&
      window.isSecureContext === false
    ) {
      return 'blocked';
    }
    if (
      typeof navigator !== 'undefined' &&
      navigator.permissions &&
      typeof navigator.permissions.query === 'function'
    ) {
      try {
        const result = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (result.state === 'granted') return 'granted';
        if (result.state === 'denied') return 'blocked';
        return 'unknown';
      } catch {
        return 'unknown';
      }
    }
    return 'unknown';
  }

  try {
    const audioPerm = await getRecordingPermissionsAsync();
    if (audioPerm.granted) return 'granted';
    if (audioPerm.canAskAgain === false) return 'blocked';
    return audioPerm.status === 'denied' ? 'denied' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Requests microphone permission strictly when the user activates Voice Assistant.
 * Releases browser media tracks immediately so no audio recording is retained.
 */
export async function requestMicrophonePermission(): Promise<{
  status: VoicePermissionStatus;
  errorMessage?: string;
}> {
  if (Platform.OS === 'web') {
    if (
      typeof window !== 'undefined' &&
      window.isSecureContext === false
    ) {
      return {
        status: 'blocked',
        errorMessage:
          'Browser microphone requires a secure origin. Open http://localhost:8081 (or HTTPS) in Chrome/Edge instead of a plain HTTP IP address.',
      };
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      // Fallback: let Web Speech API prompt if mediaDevices is unavailable (e.g. non-HTTPS localhost checks)
      return { status: 'granted' };
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      return { status: 'granted' };
    } catch (err) {
      const domErr = err as { name?: string };
      if (
        domErr?.name === 'NotAllowedError' ||
        domErr?.name === 'PermissionDeniedError'
      ) {
        return {
          status: 'blocked',
          errorMessage:
            'Microphone access is blocked in your browser. Click the microphone or lock icon in the address bar to allow microphone access.',
        };
      }
      if (domErr?.name === 'NotFoundError') {
        return {
          status: 'denied',
          errorMessage:
            'No microphone device was detected on this computer or browser.',
        };
      }
      return {
        status: 'denied',
        errorMessage:
          'Unable to access the microphone. Check browser permissions or use typed commands below.',
      };
    }
  }

  try {
    const nativeSpeech = getOptionalSpeechRecognitionModule();
    if (nativeSpeech) {
      const speechPerm = await nativeSpeech.requestPermissionsAsync();
      if (speechPerm.granted) {
        return { status: 'granted' };
      }
      return {
        status: speechPerm.canAskAgain === false ? 'blocked' : 'denied',
        errorMessage:
          speechPerm.canAskAgain === false
            ? 'Microphone permission is permanently denied. Open Android App Settings to allow Microphone access for VisionMate.'
            : 'Microphone permission is required to capture voice commands.',
      };
    }

    const audioPerm = await requestRecordingPermissionsAsync();
    if (audioPerm.granted) {
      return { status: 'granted' };
    }
    return {
      status: audioPerm.canAskAgain === false ? 'blocked' : 'denied',
      errorMessage:
        audioPerm.canAskAgain === false
          ? 'Microphone permission is permanently denied. Open Android App Settings to allow Microphone access for VisionMate.'
          : 'Microphone permission was denied. Tap Retry Permission when ready.',
    };
  } catch {
    return {
      status: 'denied',
      errorMessage: 'Failed to request microphone permission on this device.',
    };
  }
}

/**
 * Starts a live speech-to-text capture session using the native Android/iOS module
 * (in dev/prod builds) or the browser Web Speech API (on Web).
 */
export function startSpeechRecognitionSession(
  language: SupportedLanguage,
  callbacks: VoiceRecognitionCallbacks
): ActiveVoiceSession | null {
  const locale = SUPPORTED_LANGUAGES[language].speechLocale;

  if (Platform.OS === 'web') {
    const SpeechRec = getWebSpeechConstructor();
    if (!SpeechRec) {
      callbacks.onError?.(
        'Live browser speech recognition is unavailable here (supported in Chrome and Edge). You can still type or tap a voice command below.',
        'service-not-allowed'
      );
      return null;
    }

    const recognition = new SpeechRec();
    recognition.lang = locale;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    let latestTranscript = '';
    let finished = false;
    let abortedManually = false;

    recognition.onstart = () => {
      callbacks.onStart?.();
    };

    recognition.onresult = (event) => {
      if (finished || abortedManually) return;
      let combined = '';
      let isFinal = false;

      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        combined += res[0]?.transcript ?? '';
        if (res.isFinal) {
          isFinal = true;
        }
      }

      latestTranscript = combined.trim();
      if (!latestTranscript) return;

      if (isFinal) {
        finished = true;
        try {
          recognition.stop();
        } catch {
          // Ignore stop errors if already closing
        }
        callbacks.onFinalResult?.(latestTranscript);
      } else {
        callbacks.onPartialResult?.(latestTranscript);
      }
    };

    recognition.onerror = (event) => {
      if (abortedManually || finished) return;
      finished = true;
      callbacks.onError?.(
        mapSpeechErrorToMessage(event.error, event.message),
        event.error
      );
    };

    recognition.onend = () => {
      if (!abortedManually && !finished && latestTranscript) {
        finished = true;
        callbacks.onFinalResult?.(latestTranscript);
      }
      callbacks.onEnd?.();
    };

    try {
      recognition.start();
    } catch {
      callbacks.onError?.(
        'Could not start browser speech recognition. Please try again.',
        'unknown'
      );
      return null;
    }

    return {
      stop: () => {
        try {
          recognition.stop();
        } catch {
          // Ignore stop errors if already ended
        }
      },
      abort: () => {
        abortedManually = true;
        finished = true;
        try {
          recognition.abort();
        } catch {
          // Ignore abort errors
        }
      },
    };
  }

  const nativeMod = getOptionalSpeechRecognitionModule();
  if (!nativeMod) {
    callbacks.onError?.(
      'Live native speech recognition requires an Android development build (not bundled in Expo Go). Use the command input or quick-command buttons below to test Voice Assistant.',
      'service-not-allowed'
    );
    return null;
  }

  let latestTranscript = '';
  let emittedFinal = false;

  const subs = [
    nativeMod.addListener('start', () => {
      callbacks.onStart?.();
    }),
    nativeMod.addListener('result', (payload) => {
      if (emittedFinal) return;
      const evt = payload as {
        isFinal?: boolean;
        results?: { transcript?: string }[];
      };
      const transcript = evt.results?.[0]?.transcript?.trim() ?? '';
      if (!transcript) return;
      latestTranscript = transcript;

      if (evt.isFinal) {
        emittedFinal = true;
        try {
          nativeMod.stop();
        } catch {
          // Ignore stop error if already stopping
        }
        callbacks.onFinalResult?.(transcript);
      } else {
        callbacks.onPartialResult?.(transcript);
      }
    }),
    nativeMod.addListener('error', (payload) => {
      if (emittedFinal) return;
      const evt = payload as { error?: string; message?: string };
      emittedFinal = true;
      callbacks.onError?.(
        mapSpeechErrorToMessage(evt.error, evt.message),
        evt.error
      );
    }),
    nativeMod.addListener('end', () => {
      subs.forEach((s) => s.remove());
      if (!emittedFinal && latestTranscript) {
        callbacks.onFinalResult?.(latestTranscript);
      }
      callbacks.onEnd?.();
    }),
  ];

  try {
    nativeMod.start({
      lang: locale,
      interimResults: true,
      continuous: false,
      maxAlternatives: 1,
    });
  } catch {
    subs.forEach((s) => s.remove());
    callbacks.onError?.(
      'Unable to start device speech recognition. Please try again.',
      'unknown'
    );
    return null;
  }

  return {
    stop: () => {
      try {
        nativeMod.stop();
      } catch {
        // Ignore stop error
      }
    },
    abort: () => {
      emittedFinal = true;
      subs.forEach((s) => s.remove());
      try {
        nativeMod.abort();
      } catch {
        // Ignore abort error
      }
    },
  };
}

