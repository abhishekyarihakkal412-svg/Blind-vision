import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import * as Location from 'expo-location';
import {
  DEFAULT_EMERGENCY_PREFERENCES,
  addEmergencyContactRecord,
  fetchEmergencyContacts,
  fetchEmergencyPreferences,
  pushSosLocationUpdate,
  removeEmergencyContactRecord,
  restoreActiveSosSession,
  runSafeEmergencySelfTest,
  startSosSharingSession,
  stopSosSharingSession,
  updateEmergencyPreferencesRecord,
} from '@/services';
import {
  EmergencyContact,
  EmergencyPreferences,
  SosSession,
  SupportedLanguage,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';

export interface SosTriggerOutcome {
  ok: boolean;
  spokenMessage: string;
  session?: SosSession | null;
}

export interface SosCountdownOutcome {
  started: boolean;
  spokenMessage: string;
}

interface EmergencyContextValue {
  contacts: EmergencyContact[];
  preferences: EmergencyPreferences;
  activeSession: SosSession | null;
  remainingSeconds: number;
  sosCountdownSeconds: number;
  isCountdownActive: boolean;
  isStartingSos: boolean;
  errorMessage: string;
  addContact: (contact: Omit<EmergencyContact, 'id' | 'createdAt'>) => Promise<void>;
  removeContact: (contactId: string) => Promise<void>;
  updatePreferences: (patch: Partial<EmergencyPreferences>) => Promise<void>;
  startEmergencyCountdown: () => SosCountdownOutcome;
  cancelEmergencyCountdown: () => string;
  triggerEmergencySos: (eventId?: string) => Promise<SosTriggerOutcome>;
  stopEmergencySharing: (reason?: 'manual' | 'expired') => Promise<string>;
  runTestAlert: () => Promise<{ ready: boolean; summary: string }>;
  refreshEmergencyData: () => Promise<void>;
}

const EmergencyContext = createContext<EmergencyContextValue | null>(null);

function emergencyText(
  lang: SupportedLanguage,
  en: string,
  kn: string,
  hi: string
): string {
  if (lang === 'kn') return kn;
  if (lang === 'hi') return hi;
  return en;
}

export function EmergencyProvider({ children }: { children: React.ReactNode }) {
  const { settings, announce, triggerHaptic } = useAccessibility();
  const { session } = useAuth();

  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [preferences, setPreferences] = useState<EmergencyPreferences>(
    DEFAULT_EMERGENCY_PREFERENCES
  );
  const [activeSession, setActiveSession] = useState<SosSession | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [sosCountdownSeconds, setSosCountdownSeconds] = useState(0);
  const [isStartingSos, setIsStartingSos] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingEventIdRef = useRef<string | null>(null);
  const lastDispatchedEventIdRef = useRef<string | null>(null);
  const isStartingSosRef = useRef(false);
  const activeSessionRef = useRef<SosSession | null>(null);
  activeSessionRef.current = activeSession;
  const contactsRef = useRef<EmergencyContact[]>(contacts);
  contactsRef.current = contacts;
  const prefsRef = useRef<EmergencyPreferences>(preferences);
  prefsRef.current = preferences;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const tokenRef = useRef(session?.accessToken);
  tokenRef.current = session?.accessToken;
  const senderNameRef = useRef(session?.user.fullName);
  senderNameRef.current = session?.user.fullName;

  const stopWatchers = useCallback(() => {
    watchSubRef.current?.remove();
    watchSubRef.current = null;
  }, []);

  const clearCountdownTimer = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const refreshEmergencyData = useCallback(async () => {
    const [loadedContacts, loadedPrefs, restoredSession] = await Promise.all([
      fetchEmergencyContacts(tokenRef.current),
      fetchEmergencyPreferences(tokenRef.current),
      restoreActiveSosSession(tokenRef.current),
    ]);
    setContacts(loadedContacts);
    setPreferences(loadedPrefs);
    setActiveSession(restoredSession);
    if (restoredSession) {
      const rem = Math.max(
        0,
        Math.round(
          (new Date(restoredSession.expiresAt).getTime() - Date.now()) / 1000
        )
      );
      setRemainingSeconds(rem);
    } else {
      setRemainingSeconds(0);
    }
  }, []);

  useEffect(() => {
    void refreshEmergencyData();
    return () => {
      stopWatchers();
      clearCountdownTimer();
    };
  }, [clearCountdownTimer, refreshEmergencyData, session?.accessToken, stopWatchers]);

  const stopEmergencySharing = useCallback(
    async (reason: 'manual' | 'expired' = 'manual'): Promise<string> => {
      stopWatchers();
      const current = activeSessionRef.current;
      await stopSosSharingSession(current, tokenRef.current);
      setActiveSession(null);
      setRemainingSeconds(0);
      setErrorMessage('');
      const lang = settingsRef.current.language;
      const msg =
        reason === 'expired'
          ? emergencyText(
              lang,
              'Emergency live location sharing window has ended and sharing has stopped.',
              'ತುರ್ತು ಲೈವ್ ಸ್ಥಳ ಹಂಚಿಕೆ ಅವಧಿ ಮುಗಿದಿದೆ ಮತ್ತು ಹಂಚಿಕೆ ನಿಂತಿದೆ.',
              'आपातकालीन लाइव लोकेशन शेयरिंग की समय-सीमा समाप्त हो गई है और शेयरिंग बंद हो गई है।'
            )
          : emergencyText(
              lang,
              'Live location sharing stopped.',
              'ಲೈವ್ ಸ್ಥಳ ಹಂಚಿಕೆಯನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ.',
              'लाइव लोकेशन शेयरिंग रोक दी गई है।'
            );
      triggerHaptic('light');
      announce(msg, { speak: true, interrupt: true });
      return msg;
    },
    [announce, stopWatchers, triggerHaptic]
  );

  // Countdown + live GPS watch while an SOS session is active
  useEffect(() => {
    if (!activeSession || !activeSession.isActive) {
      stopWatchers();
      setRemainingSeconds(0);
      return;
    }

    let cancelled = false;
    const interval = setInterval(() => {
      const rem = Math.max(
        0,
        Math.round(
          (new Date(activeSession.expiresAt).getTime() - Date.now()) / 1000
        )
      );
      setRemainingSeconds(rem);
      if (rem <= 0 && !cancelled) {
        clearInterval(interval);
        void stopEmergencySharing('expired');
      }
    }, 1000);

    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted || cancelled) return;
        watchSubRef.current = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 15000,
            distanceInterval: 15,
          },
          (loc) => {
            const current = activeSessionRef.current;
            if (!current || !current.isActive || cancelled) return;
            void pushSosLocationUpdate({
              session: current,
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracyMeters: loc.coords.accuracy ?? null,
              accessToken: tokenRef.current,
            }).then((updated) => {
              if (!cancelled && updated.isActive) {
                setActiveSession(updated);
              }
            });
          }
        );
      } catch {
        // Keep active session even if background watch throws transiently
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(interval);
      stopWatchers();
    };
  }, [activeSession?.sessionId, activeSession?.isActive, stopEmergencySharing, stopWatchers]);

  const addContact = useCallback(
    async (contact: Omit<EmergencyContact, 'id' | 'createdAt'>) => {
      const updated = await addEmergencyContactRecord(contact, tokenRef.current);
      setContacts(updated);
    },
    []
  );

  const removeContact = useCallback(async (contactId: string) => {
    const updated = await removeEmergencyContactRecord(
      contactId,
      tokenRef.current
    );
    setContacts(updated);
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<EmergencyPreferences>) => {
      const updated = await updateEmergencyPreferencesRecord(
        patch,
        tokenRef.current
      );
      setPreferences(updated);
    },
    []
  );

  const triggerEmergencySos = useCallback(async (explicitEventId?: string): Promise<SosTriggerOutcome> => {
    if (isStartingSosRef.current) {
      return {
        ok: false,
        spokenMessage: 'Emergency SOS is already being processed.',
      };
    }

    const eventId =
      explicitEventId?.trim() ||
      `sos_evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    if (lastDispatchedEventIdRef.current === eventId) {
      return {
        ok: true,
        spokenMessage: 'Emergency alert for this event was already processed.',
        session: activeSessionRef.current,
      };
    }

    const lang = settingsRef.current.language;
    const currentContacts = contactsRef.current;
    const currentPrefs = prefsRef.current;
    setErrorMessage('');

    if (!currentPrefs.locationSharingConsent) {
      const msg = emergencyText(
        lang,
        'Emergency location sharing consent is required before sending an alert. Open Emergency Settings to review and enable consent.',
        'ತುರ್ತು ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸುವ ಮೊದಲು ಸ್ಥಳ ಹಂಚಿಕೆ ಒಪ್ಪಿಗೆ ಅಗತ್ಯವಿದೆ. ದಯವಿಟ್ಟು ತುರ್ತು ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ.',
        'आपातकालीन अलर्ट भेजने से पहले लोकेशन शेयरिंग की सहमति आवश्यक है। कृपया इमरजेंसी सेटिंग्स खोलें।'
      );
      setErrorMessage(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return { ok: false, spokenMessage: msg };
    }

    if (currentContacts.length === 0) {
      const msg = emergencyText(
        lang,
        'No trusted family contacts are saved yet. Please add at least one emergency contact in Settings first.',
        'ಇನ್ನೂ ಯಾವುದೇ ನಂಬಿಕಸ್ಥ ಕುಟುಂಬ ಸಂಪರ್ಕಗಳನ್ನು ಸೇರಿಸಲಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೊದಲು ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಸಂಪರ್ಕವನ್ನು ಸೇರಿಸಿ.',
        'अभी कोई विश्वसनीय परिवार संपर्क नहीं जोड़ा गया है। कृपया पहले सेटिंग्स में आपातकालीन संपर्क जोड़ें।'
      );
      setErrorMessage(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return { ok: false, spokenMessage: msg };
    }

    isStartingSosRef.current = true;
    setIsStartingSos(true);
    announce(
      emergencyText(
        lang,
        'Preparing emergency alert and checking your current GPS location.',
        'ತುರ್ತು ಎಚ್ಚರಿಕೆಯನ್ನು ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ ಮತ್ತು ಪ್ರಸ್ತುತ GPS ಸ್ಥಳವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.',
        'आपातकालीन अलर्ट तैयार किया जा रहा है और आपका वर्तमान GPS स्थान जाँचा जा रहा है।'
      ),
      { speak: true, interrupt: true }
    );

    try {
      let latitude: number | null = null;
      let longitude: number | null = null;
      let accuracyMeters: number | null = null;
      let gpsNote = '';

      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.granted) {
          const gpsOn = await Location.hasServicesEnabledAsync().catch(() => true);
          if (gpsOn) {
            try {
              const pos = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.High,
              });
              latitude = pos.coords.latitude;
              longitude = pos.coords.longitude;
              accuracyMeters = pos.coords.accuracy ?? null;
            } catch {
              const lastPos = await Location.getLastKnownPositionAsync().catch(() => null);
              if (lastPos) {
                latitude = lastPos.coords.latitude;
                longitude = lastPos.coords.longitude;
                accuracyMeters = lastPos.coords.accuracy ?? null;
              } else {
                gpsNote = ' GPS location was unavailable.';
              }
            }
          } else {
            gpsNote = ' GPS services are turned off.';
          }
        } else {
          gpsNote = ' Location permission is not granted.';
        }
      } catch {
        gpsNote = ' GPS location was unavailable.';
      }

      lastDispatchedEventIdRef.current = eventId;

      const started = await startSosSharingSession({
        latitude,
        longitude,
        accuracyMeters,
        contacts: currentContacts,
        preferences: currentPrefs,
        senderName: senderNameRef.current,
        language: lang,
        accessToken: tokenRef.current,
        eventId,
      });

      const primaryContact =
        currentContacts.find((c) => c.priority === 'primary') ?? currentContacts[0];
      const serverDelivered = started.serverDeliveryStatus === 'delivered';
      const serverAccepted = started.serverDeliveryStatus === 'accepted';
      const serverUnknown = started.serverDeliveryStatus === 'unknown';
      const smsDelivered =
        started.nativeSmsStatus === 'sent' || started.nativeSmsStatus === 'partial';

      if (!serverDelivered && !serverAccepted && !serverUnknown && !smsDelivered) {
        await stopSosSharingSession(started, tokenRef.current);
        const detail =
          started.nativeSmsDetail ||
          started.serverDeliveryDetail ||
          'Emergency messaging service is unavailable.';
        const failMsg =
          `Emergency alert was not sent automatically: ${detail} Say Call Emergency Contact to call ${primaryContact?.name ?? 'your emergency contact'} directly.`;
        setErrorMessage(failMsg);
        triggerHaptic('error');
        announce(failMsg, { speak: true, interrupt: true });
        return { ok: false, spokenMessage: failMsg };
      }

      setActiveSession(started);
      setRemainingSeconds(started.remainingSeconds);
      triggerHaptic(serverUnknown ? 'medium' : 'success');

      const contactNames = currentContacts.map((c) => c.name).join(', ');
      const locationSummary = started.mapUrl
        ? 'with your current Google Maps location link'
        : 'without GPS coordinates because GPS was unavailable';
      const okMsg =
        serverDelivered
          ? `Emergency SMS delivery confirmed by carrier for ${contactNames} ${locationSummary}.${gpsNote} Live sharing window is ${currentPrefs.shareDurationMinutes} minutes.`
          : serverAccepted
            ? `Emergency alert accepted by SMS provider for ${contactNames} ${locationSummary} (recipient delivery depends on carrier).${gpsNote} Live sharing window is ${currentPrefs.shareDurationMinutes} minutes.`
            : serverUnknown
              ? `Emergency relay timed out after submission; delivery status is uncertain so duplicate SMS was prevented. Say Call Emergency Contact to call ${primaryContact?.name ?? 'your emergency contact'} directly.`
              : started.nativeSmsStatus === 'sent'
                ? `Emergency SMS submitted to your mobile carrier for ${contactNames} ${locationSummary}.${gpsNote} Live sharing window is ${currentPrefs.shareDurationMinutes} minutes.`
                : `Emergency SMS partially submitted for ${contactNames} ${locationSummary}.${gpsNote} ${started.nativeSmsDetail ?? ''}`;

      announce(okMsg, { speak: true, interrupt: true });
      return { ok: true, spokenMessage: okMsg, session: started };
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Unable to send emergency alert: ${err.message}`
          : 'Unable to reach the emergency sharing service.';
      setErrorMessage(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return { ok: false, spokenMessage: msg };
    } finally {
      isStartingSosRef.current = false;
      setIsStartingSos(false);
    }
  }, [announce, triggerHaptic]);

  const cancelEmergencyCountdown = useCallback((): string => {
    clearCountdownTimer();
    pendingEventIdRef.current = null;
    setSosCountdownSeconds(0);
    const lang = settingsRef.current.language;
    const msg = emergencyText(
      lang,
      'Emergency SOS cancelled. No alert was sent.',
      'ತುರ್ತು SOS ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ. ಯಾವುದೇ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಲಾಗಿಲ್ಲ.',
      'आपातकालीन SOS रद्द कर दिया गया। कोई अलर्ट नहीं भेजा गया।'
    );
    triggerHaptic('light');
    announce(msg, { speak: true, interrupt: true });
    return msg;
  }, [announce, clearCountdownTimer, triggerHaptic]);

  const startEmergencyCountdown = useCallback((): SosCountdownOutcome => {
    const lang = settingsRef.current.language;
    const currentContacts = contactsRef.current;
    const currentPrefs = prefsRef.current;

    if (!currentPrefs.locationSharingConsent) {
      const msg = emergencyText(
        lang,
        'Emergency location sharing consent is required before activating SOS. Open Emergency Settings to enable consent.',
        'SOS ಸಕ್ರಿಯಗೊಳಿಸುವ ಮೊದಲು ಸ್ಥಳ ಹಂಚಿಕೆ ಒಪ್ಪಿಗೆ ಅಗತ್ಯವಿದೆ. ದಯವಿಟ್ಟು ತುರ್ತು ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ.',
        'SOS सक्रिय करने से पहले लोकेशन शेयरिंग सहमति आवश्यक है। कृपया इमरजेंसी सेटिंग्स खोलें।'
      );
      setErrorMessage(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return { started: false, spokenMessage: msg };
    }

    if (currentContacts.length === 0) {
      const msg = emergencyText(
        lang,
        'No emergency contacts are configured. Add a primary emergency contact in Emergency Settings first.',
        'ಯಾವುದೇ ತುರ್ತು ಸಂಪರ್ಕಗಳನ್ನು ಸೇರಿಸಲಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೊದಲು ತುರ್ತು ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಸಂಪರ್ಕವನ್ನು ಸೇರಿಸಿ.',
        'कोई आपातकालीन संपर्क नहीं जोड़ा गया है। कृपया पहले इमरजेंसी सेटिंग्स में संपर्क जोड़ें।'
      );
      setErrorMessage(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return { started: false, spokenMessage: msg };
    }

    if (countdownTimerRef.current || isStartingSosRef.current) {
      const msg = 'Emergency SOS countdown is already active. Say Cancel Emergency to stop.';
      return { started: true, spokenMessage: msg };
    }

    const eventId = `sos_evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    pendingEventIdRef.current = eventId;
    let remaining = 5;
    setSosCountdownSeconds(remaining);
    triggerHaptic('medium');

    const startMsg = emergencyText(
      lang,
      'Emergency SOS activated. Sending alert in 5 seconds. Say Cancel Emergency to stop.',
      'ತುರ್ತು SOS ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ. 5 ಸೆಕೆಂಡುಗಳಲ್ಲಿ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ. ನಿಲ್ಲಿಸಲು ಕ್ಯಾನ್ಸಲ್ ಎಮರ್ಜೆನ್ಸಿ ಎಂದು ಹೇಳಿ.',
      'आपातकालीन SOS सक्रिय हो गया है। 5 सेकंड में अलर्ट भेजा जा रहा है। रोकने के लिए कैंसल इमरजेंसी बोलें।'
    );

    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setSosCountdownSeconds(remaining);
        return;
      }
      clearCountdownTimer();
      setSosCountdownSeconds(0);
      const evt = pendingEventIdRef.current ?? eventId;
      pendingEventIdRef.current = null;
      void triggerEmergencySos(evt);
    }, 1000);

    return { started: true, spokenMessage: startMsg };
  }, [clearCountdownTimer, triggerEmergencySos, triggerHaptic, announce]);

  const runTestAlert = useCallback(async () => {
    const baseResult = runSafeEmergencySelfTest(
      contactsRef.current,
      prefsRef.current
    );
    let gpsNote = '';
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      gpsNote = perm.granted
        ? ' Location permission is granted.'
        : ' Note: Location permission is not granted yet.';
    } catch {
      gpsNote = '';
    }
    const summary = `${baseResult.summary}${gpsNote}`;
    triggerHaptic(baseResult.ready ? 'success' : 'error');
    announce(summary, { speak: true, interrupt: true });
    return { ready: baseResult.ready, summary };
  }, [announce, triggerHaptic]);

  return (
    <EmergencyContext.Provider
      value={{
        contacts,
        preferences,
        activeSession,
        remainingSeconds,
        sosCountdownSeconds,
        isCountdownActive: sosCountdownSeconds > 0,
        isStartingSos,
        errorMessage,
        addContact,
        removeContact,
        updatePreferences,
        startEmergencyCountdown,
        cancelEmergencyCountdown,
        triggerEmergencySos,
        stopEmergencySharing,
        runTestAlert,
        refreshEmergencyData,
      }}
    >
      {children}
    </EmergencyContext.Provider>
  );
}

export function useEmergency(): EmergencyContextValue {
  const ctx = useContext(EmergencyContext);
  if (!ctx) {
    throw new Error('useEmergency must be used inside EmergencyProvider');
  }
  return ctx;
}
