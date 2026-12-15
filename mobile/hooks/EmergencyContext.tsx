import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Platform } from 'react-native';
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

interface EmergencyContextValue {
  contacts: EmergencyContact[];
  preferences: EmergencyPreferences;
  activeSession: SosSession | null;
  remainingSeconds: number;
  isStartingSos: boolean;
  errorMessage: string;
  addContact: (contact: Omit<EmergencyContact, 'id' | 'createdAt'>) => Promise<void>;
  removeContact: (contactId: string) => Promise<void>;
  updatePreferences: (patch: Partial<EmergencyPreferences>) => Promise<void>;
  triggerEmergencySos: () => Promise<SosTriggerOutcome>;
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
  const [isStartingSos, setIsStartingSos] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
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
    };
  }, [refreshEmergencyData, session?.accessToken, stopWatchers]);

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

  const triggerEmergencySos = useCallback(async (): Promise<SosTriggerOutcome> => {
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

    setIsStartingSos(true);
    announce(
      emergencyText(
        lang,
        'Starting emergency process. Getting your current GPS location.',
        'ತುರ್ತು ಪ್ರಕ್ರಿಯೆಯನ್ನು ಪ್ರಾರಂಭಿಸಲಾಗುತ್ತಿದೆ. ನಿಮ್ಮ ಪ್ರಸ್ತುತ GPS ಸ್ಥಳವನ್ನು ಪಡೆಯಲಾಗುತ್ತಿದೆ.',
        'आपातकालीन प्रक्रिया शुरू की जा रही है। आपका वर्तमान GPS स्थान प्राप्त किया जा रहा है।'
      ),
      { speak: true, interrupt: true }
    );

    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        const msg =
          perm.canAskAgain === false
            ? 'Location permission is blocked. Enable location access in device Settings before sending an emergency location alert.'
            : 'Location permission was denied. Cannot share your GPS location without location permission.';
        setErrorMessage(msg);
        triggerHaptic('error');
        announce(msg, { speak: true, interrupt: true });
        return { ok: false, spokenMessage: msg };
      }

      const gpsOn = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!gpsOn) {
        const msg =
          'GPS location services are turned off on your device. Please enable GPS and try again.';
        setErrorMessage(msg);
        triggerHaptic('error');
        announce(msg, { speak: true, interrupt: true });
        return { ok: false, spokenMessage: msg };
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const started = await startSosSharingSession({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy ?? null,
        contacts: currentContacts,
        preferences: currentPrefs,
        senderName: senderNameRef.current,
        language: lang,
        accessToken: tokenRef.current,
      });

      if (started.nativeSmsStatus === 'cancelled') {
        await stopSosSharingSession(started, tokenRef.current);
        const cancelMsg =
          'Emergency SMS was cancelled. No emergency alert was sent and live location sharing was stopped.';
        setErrorMessage(cancelMsg);
        triggerHaptic('light');
        announce(cancelMsg, { speak: true, interrupt: true });
        return { ok: false, spokenMessage: cancelMsg };
      }

      if (
        started.serverDeliveryStatus !== 'delivered' &&
        started.nativeSmsStatus === 'unavailable'
      ) {
        await stopSosSharingSession(started, tokenRef.current);
        const failMsg =
          Platform.OS === 'web'
            ? 'Your browser cannot send SMS messages directly, and no backend SMS relay is configured. Location sharing was not delivered. Please call your emergency contact directly or use VisionMate on Android.'
            : 'Emergency messaging service is unavailable on this device and no backend alert relay is configured. Location was not shared.';
        setErrorMessage(failMsg);
        triggerHaptic('error');
        announce(failMsg, { speak: true, interrupt: true });
        return { ok: false, spokenMessage: failMsg };
      }

      setActiveSession(started);
      setRemainingSeconds(started.remainingSeconds);
      triggerHaptic('success');

      const contactNames = currentContacts.map((c) => c.name).join(', ');
      let okMsg = '';
      if (started.serverDeliveryStatus === 'delivered' || started.nativeSmsStatus === 'sent') {
        okMsg = `Emergency alert sent to ${contactNames} with your current location map link. Live location sharing is active for ${currentPrefs.shareDurationMinutes} minutes. Say Stop sharing anytime.`;
      } else {
        okMsg = `Emergency SMS prepared for ${contactNames} with your current location map link. Press Send in your messaging app to notify them. Live location sharing is active for ${currentPrefs.shareDurationMinutes} minutes.`;
      }

      announce(okMsg, { speak: true, interrupt: true });
      return { ok: true, spokenMessage: okMsg, session: started };
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Unable to share emergency location: ${err.message}`
          : 'Unable to obtain GPS location or reach the emergency sharing service.';
      setErrorMessage(msg);
      triggerHaptic('error');
      announce(msg, { speak: true, interrupt: true });
      return { ok: false, spokenMessage: msg };
    } finally {
      setIsStartingSos(false);
    }
  }, [announce, triggerHaptic]);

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
        isStartingSos,
        errorMessage,
        addContact,
        removeContact,
        updatePreferences,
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
