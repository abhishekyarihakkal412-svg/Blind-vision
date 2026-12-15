import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { ASSISTIVE_NAVIGATION_DISCLAIMER } from '@/constants';
import {
  buildSimulatedPlaces,
  buildSimulatedWalkingRoute,
  calculateBearingDegrees,
  distanceToPolylineMeters,
  fetchReverseGeocode,
  fetchWalkingRoute,
  formatCompassOrientationCue,
  formatDistanceSpoken,
  formatDurationSpoken,
  haversineDistanceMeters,
  inferCategoryAndQueryFromSpeech,
  isValidCoordinatePair,
  loadNavDisclaimerSpoken,
  saveNavDisclaimerSpoken,
  searchNavigationPlaces,
  speakText,
  stopSpeech,
} from '@/services';
import {
  LocationFix,
  LocationPermissionState,
  NavigationPlace,
  NavigationRoute,
  NavigationStatus,
  PlaceCategory,
  SupportedLanguage,
} from '@/types';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';

const GPS_STALE_TIMEOUT_MS = 16000;
const MAX_LOCATION_AGE_MS = 20000;
const MODERATE_ACCURACY_WARNING_METERS = 150;
const MAX_ACCEPTABLE_ACCURACY_METERS = 1000;
const MAX_UNUSABLE_ACCURACY_METERS = 50000;
const ROUTE_DEVIATION_BASE_METERS = 45;
const ARRIVAL_RADIUS_METERS = 20;
const STEP_COMPLETE_RADIUS_METERS = 15;

function navLocalized(
  language: SupportedLanguage,
  en: string,
  kn: string,
  hi: string
): string {
  if (language === 'kn') return kn;
  if (language === 'hi') return hi;
  return en;
}

/**
 * Manages GPS permission, location monitoring, GPS loss alerts, accessible place search,
 * destination confirmation, walking turn-by-turn guidance, route deviation recalculation,
 * pause/resume/repeat, and safe indoor route simulation.
 */
export function useSmartNavigationState() {
  const { settings, announce, triggerHaptic } = useAccessibility();
  const { session } = useAuth();

  const [permissionState, setPermissionState] =
    useState<LocationPermissionState>('unknown');
  const [status, setStatus] = useState<NavigationStatus>('idle');
  const [currentLocation, setCurrentLocation] = useState<LocationFix | null>(
    null
  );
  const [currentAreaLabel, setCurrentAreaLabel] = useState('');
  const [searchResults, setSearchResults] = useState<NavigationPlace[]>([]);
  const [selectedDestination, setSelectedDestination] =
    useState<NavigationPlace | null>(null);
  const [pendingStartPlace, setPendingStartPlace] =
    useState<NavigationPlace | null>(null);
  const [activeRoute, setActiveRoute] = useState<NavigationRoute | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [isVoicePaused, setIsVoicePaused] = useState(false);
  const [showStopConfirm, setShowStopConfirm] = useState(false);
  const [isSimulationMode, setIsSimulationMode] = useState(false);
  const [lastInstructionText, setLastInstructionText] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [clarificationPrompt, setClarificationPrompt] = useState('');
  const [lastSearchRadiusMeters, setLastSearchRadiusMeters] = useState<number>(500);
  const [wasRadiusExpanded, setWasRadiusExpanded] = useState(false);

  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
  const staleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRerouteAtRef = useRef<number>(0);
  const lastMilestoneRef = useRef<string>('');
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const pausedRef = useRef(isVoicePaused);
  pausedRef.current = isVoicePaused;
  const statusRef = useRef(status);
  statusRef.current = status;
  const routeRef = useRef<NavigationRoute | null>(null);
  routeRef.current = activeRoute;
  const stepIdxRef = useRef(currentStepIndex);
  stepIdxRef.current = currentStepIndex;
  const destRef = useRef<NavigationPlace | null>(null);
  destRef.current = selectedDestination;
  const accessTokenRef = useRef(session?.accessToken);
  accessTokenRef.current = session?.accessToken;

  const speakNav = useCallback(
    (text: string, force = false) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setLastInstructionText(cleaned);
      if (pausedRef.current && !force) return;
      if (!settingsRef.current.voiceFeedbackEnabled) {
        announce(cleaned, { speak: false });
        return;
      }
      announce(cleaned, { speak: true, interrupt: true });
    },
    [announce]
  );

  const clearGpsTimersAndWatch = useCallback(() => {
    if (staleTimerRef.current) {
      clearTimeout(staleTimerRef.current);
      staleTimerRef.current = null;
    }
    watchSubRef.current?.remove();
    watchSubRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      clearGpsTimersAndWatch();
      stopSpeech();
    };
  }, [clearGpsTimersAndWatch]);

  const scheduleGpsWatchdog = useCallback(() => {
    if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
    staleTimerRef.current = setTimeout(() => {
      if (statusRef.current === 'navigating') {
        setStatus('gps-lost');
        const msg = navLocalized(
          settingsRef.current.language,
          'GPS signal lost or delayed. Please pause walking in a safe spot until GPS signal returns.',
          'GPS ಸಿಗ್ನಲ್ ಕಳೆದುಹೋಗಿದೆ. ದಯವಿಟ್ಟು ಸುರಕ್ಷಿತ ಸ್ಥಳದಲ್ಲಿ ನಿಲ್ಲಿರಿ.',
          'GPS सिग्नल खो गया है। कृपया सिग्नल वापस आने तक सुरक्षित स्थान पर रुकें।'
        );
        setErrorMessage(msg);
        triggerHaptic('error');
        speakNav(msg, true);
      }
    }, GPS_STALE_TIMEOUT_MS);
  }, [speakNav, triggerHaptic]);

  const ensureLocationFix = useCallback(
    async (
      speakConfirmation = false,
      _forceFresh = false
    ): Promise<{ ok: boolean; fix?: LocationFix; message: string }> => {
      setErrorMessage('');
      setStatus((prev) => (prev === 'navigating' ? prev : 'locating'));

      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) {
          const permState: LocationPermissionState =
            perm.canAskAgain === false ? 'blocked' : 'denied';
          setPermissionState(permState);
          setStatus('error');
          const msg =
            permState === 'blocked'
              ? 'Location permission is permanently denied. Open Android or browser settings to allow location access, or use Indoor Simulation mode below.'
              : 'Location permission was denied. Please allow location access to find nearby places and walk with voice directions.';
          setErrorMessage(msg);
          triggerHaptic('error');
          if (speakConfirmation) speakNav(msg, true);
          return { ok: false, message: msg };
        }
        setPermissionState('granted');

        const servicesEnabled = await Location.hasServicesEnabledAsync().catch(
          () => true
        );
        if (!servicesEnabled) {
          setStatus('gps-lost');
          const msg =
            'Device GPS location services are turned off. Please enable GPS in device settings, or use Indoor Route Simulation.';
          setErrorMessage(msg);
          triggerHaptic('error');
          if (speakConfirmation) speakNav(msg, true);
          return { ok: false, message: msg };
        }

        // Request High GPS accuracy so Android uses real GPS instead of coarse IP/network cache
        let pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        let rawAcc =
          pos.coords.accuracy !== null ? Math.round(pos.coords.accuracy) : null;

        // If accuracy is coarse (> 100 m), retry once with BestForNavigation
        if (rawAcc !== null && rawAcc > 100 && Platform.OS !== 'web') {
          try {
            const refined = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.BestForNavigation,
            });
            const refinedAcc =
              refined.coords.accuracy !== null
                ? Math.round(refined.coords.accuracy)
                : null;
            if (refinedAcc === null || refinedAcc < rawAcc) {
              pos = refined;
              rawAcc = refinedAcc;
            }
          } catch {
            // Keep first reading if retry fails
          }
        }

        if (!isValidCoordinatePair(pos.coords.latitude, pos.coords.longitude)) {
          setStatus('gps-lost');
          const badMsg =
            'Received invalid GPS coordinates from device sensor. Move near open sky or a window and try again.';
          setErrorMessage(badMsg);
          triggerHaptic('error');
          if (speakConfirmation) speakNav(badMsg, true);
          return { ok: false, message: badMsg };
        }

        if (rawAcc !== null && rawAcc > MAX_UNUSABLE_ACCURACY_METERS) {
          setStatus('gps-lost');
          const weakMsg = `GPS signal is unusable (accuracy about ${rawAcc} meters). Please step near a window or open sky before searching nearby places.`;
          setErrorMessage(weakMsg);
          triggerHaptic('error');
          if (speakConfirmation) speakNav(weakMsg, true);
          return { ok: false, message: weakMsg };
        }

        const isCoarseFix =
          rawAcc !== null && rawAcc > MAX_ACCEPTABLE_ACCURACY_METERS;

        const fix: LocationFix = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: rawAcc,
          timestamp: Date.now(),
        };
        setCurrentLocation(fix);
        setIsSimulationMode(false);
        setStatus((prev) => (prev === 'locating' ? 'idle' : prev));
        setErrorMessage('');

        const geo = await fetchReverseGeocode({
          latitude: fix.latitude,
          longitude: fix.longitude,
          language: settingsRef.current.language,
          accessToken: accessTokenRef.current,
        }).catch(() => ({
          area: `${fix.latitude.toFixed(4)}, ${fix.longitude.toFixed(4)}`,
          address: `Latitude ${fix.latitude.toFixed(5)}, Longitude ${fix.longitude.toFixed(5)}`,
        }));
        setCurrentAreaLabel(geo.area);

        const accNote = isCoarseFix
          ? ` Note: GPS accuracy is coarse (within about ${rawAcc} meters), so distances are approximate.`
          : fix.accuracyMeters !== null
            ? ` GPS accuracy within ${fix.accuracyMeters} meters.`
            : '';
        const readyMsg = navLocalized(
          settingsRef.current.language,
          `Your current location is ${geo.area}.${accNote}`,
          `ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಸ್ಥಳ ${geo.area}.${accNote}`,
          `आपका वर्तमान स्थान ${geo.area} है।${accNote}`
        );
        if (speakConfirmation) speakNav(readyMsg, true);
        return { ok: true, fix, message: readyMsg };
      } catch (err) {
        setStatus('gps-lost');
        const msg =
          err instanceof Error && /denied|permission/i.test(err.message)
            ? 'Location permission is required. Allow location access or use Indoor Route Simulation.'
            : 'Unable to detect your GPS location right now. Move near a window or outdoors, or use Indoor Route Simulation.';
        setErrorMessage(msg);
        triggerHaptic('error');
        if (speakConfirmation) speakNav(msg, true);
        return { ok: false, message: msg };
      }
    },
    [speakNav, triggerHaptic]
  );

  const searchDestinations = useCallback(
    async (
      rawQuery: string,
      explicitCategory?: PlaceCategory
    ): Promise<{ ok: boolean; spokenMessage: string }> => {
      setErrorMessage('');
      setClarificationPrompt('');

      const inferred = inferCategoryAndQueryFromSpeech(rawQuery);
      const category = explicitCategory ?? inferred.category;
      const query = explicitCategory ? rawQuery.trim() : inferred.cleanedQuery;
      const isNearestAvailable = query === 'nearest_available';

      // Always ensure GPS is fresh (<= 20s old) and accurate before running nearby search
      const fixAge = currentLocation ? Date.now() - currentLocation.timestamp : Infinity;
      const needsFreshFix =
        !currentLocation ||
        !isValidCoordinatePair(currentLocation.latitude, currentLocation.longitude) ||
        (!isSimulationMode && fixAge > MAX_LOCATION_AGE_MS);

      let fix = currentLocation;
      if (needsFreshFix || !fix) {
        const locOutcome = await ensureLocationFix(false, true);
        if (!locOutcome.ok || !locOutcome.fix) {
          speakNav(locOutcome.message, true);
          return { ok: false, spokenMessage: locOutcome.message };
        }
        fix = locOutcome.fix;
      }

      setStatus('searching');
      try {
        const outcome = await searchNavigationPlaces({
          query,
          category,
          latitude: fix.latitude,
          longitude: fix.longitude,
          radiusMeters: /50\s*(?:kilometres|kilometers|km)/i.test(rawQuery) ? 50000 : 500,
          accuracyMeters: fix.accuracyMeters,
          language: settingsRef.current.language,
          accessToken: accessTokenRef.current,
        });

        const usedRadius = outcome.searchRadiusMeters ?? 50000;
        setLastSearchRadiusMeters(usedRadius);
        setWasRadiusExpanded(Boolean(outcome.expandedRadius));
        setSearchResults(outcome.places);

        if (outcome.needsClarification || outcome.places.length === 0) {
          const msg =
            outcome.clarificationMessage ??
            "I couldn't find any matching places within 50 kilometres of your current location.";
          setClarificationPrompt(msg);
          setStatus('idle');
          speakNav(msg, true);
          return { ok: false, spokenMessage: msg };
        }

        setStatus('selecting');
        const radiusLabel = formatDistanceSpoken(
          usedRadius,
          settingsRef.current.language
        );
        const expansionNotice = outcome.expandedRadius
          ? navLocalized(
              settingsRef.current.language,
              `Nothing found within 500 meters, so I expanded the search to ${radiusLabel}. `,
              `500 ಮೀಟರ್‌ನಲ್ಲಿ ಯಾವುದೂ ಸಿಗಲಿಲ್ಲ, ಆದ್ದರಿಂದ ಹುಡುಕಾಟವನ್ನು ${radiusLabel} ಗೆ ವಿಸ್ತರಿಸಲಾಗಿದೆ. `,
              `500 मीटर में कुछ नहीं मिला, इसलिए खोज को ${radiusLabel} तक बढ़ाया गया है। `
            )
          : navLocalized(
              settingsRef.current.language,
              `Searching within ${radiusLabel}. `,
              `${radiusLabel} ಒಳಗೆ ಹುಡುಕಲಾಗುತ್ತಿದೆ. `,
              `${radiusLabel} के भीतर खोजा गया। `
            );

        const top3 = outcome.places.slice(0, 3);
        const listSpoken = top3
          .map(
            (p, i) =>
              `Option ${i + 1}: ${p.name}, ${formatDistanceSpoken(p.distanceMeters, settingsRef.current.language)} away`
          )
          .join('. ');

        const first = outcome.places[0];
        const firstDist = formatDistanceSpoken(
          first.distanceMeters,
          settingsRef.current.language
        );
        const accuracyCaveat =
          fix.accuracyMeters !== null &&
          fix.accuracyMeters > MODERATE_ACCURACY_WARNING_METERS
            ? navLocalized(
                settingsRef.current.language,
                `Note: GPS accuracy is approximate (${fix.accuracyMeters} meters), so distances may vary indoors. `,
                `ಸೂಚನೆ: GPS ನಿಖರತೆ ಸುಮಾರು ${fix.accuracyMeters} ಮೀಟರ್ ಇದೆ, ಆದ್ದರಿಂದ ದೂರಗಳು ಅಂದಾಜಾಗಿರಬಹುದು. `,
                `ध्यान दें: GPS सटीकता लगभग ${fix.accuracyMeters} मीटर है, इसलिए अंदर दूरी अनुमानित हो सकती है। `
              )
            : '';
        const msg = isNearestAvailable
          ? navLocalized(
              settingsRef.current.language,
              `${accuracyCaveat}${expansionNotice}The nearest available place is ${first.name}, ${firstDist} away. ${listSpoken}. Say Option 1 to navigate or Repeat nearby places.`,
              `${accuracyCaveat}${expansionNotice}ಅತ್ಯಂತ ಹತ್ತಿರದ ಸ್ಥಳ ${first.name}, ${firstDist} ದೂರದಲ್ಲಿದೆ. ${listSpoken}.`,
              `${accuracyCaveat}${expansionNotice}सबसे नजदीकी स्थान ${first.name} है, जो ${firstDist} दूर है। ${listSpoken}।`
            )
          : navLocalized(
              settingsRef.current.language,
              `${accuracyCaveat}${expansionNotice}Found ${outcome.places.length} nearby ${outcome.places.length === 1 ? 'place' : 'places'}. ${listSpoken}. Say Option 1 to review or Repeat nearby places.`,
              `${accuracyCaveat}${expansionNotice}${outcome.places.length} ಹತ್ತಿರದ ಸ್ಥಳಗಳು ಕಂಡುಬಂದಿವೆ. ${listSpoken}. ದಯವಿಟ್ಟು ಆಯ್ಕೆಮಾಡಿ.`,
              `${accuracyCaveat}${expansionNotice}${outcome.places.length} पास के स्थान मिले हैं। ${listSpoken}। कृपया एक विकल्प चुनें।`
            );
        speakNav(msg, true);
        return { ok: true, spokenMessage: msg };
      } catch (err) {
        setStatus('error');
        const raw = err instanceof Error ? err.message : '';
        const msg = /network|fetch|timeout/i.test(raw)
          ? 'Network connection failed while searching nearby places. Check internet connection and FastAPI server, or load Simulation Mode.'
          : raw || 'Unable to search nearby places right now.';
        setErrorMessage(msg);
        triggerHaptic('error');
        speakNav(msg, true);
        return { ok: false, spokenMessage: msg };
      }
    },
    [currentLocation, ensureLocationFix, isSimulationMode, speakNav, triggerHaptic]
  );

  const repeatNearbyPlaces = useCallback(() => {
    if (searchResults.length === 0) {
      const emptyMsg = navLocalized(
        settingsRef.current.language,
        'No nearby places have been searched yet. Say Find nearby hospitals or Tell me the nearest available place.',
        'ಇನ್ನೂ ಯಾವುದೇ ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಲಾಗಿಲ್ಲ. ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆ ಹುಡುಕಿ ಎಂದು ಹೇಳಿ.',
        'अभी तक कोई पास का स्थान नहीं खोजा गया है। नजदीकी अस्पताल खोजें कहें।'
      );
      speakNav(emptyMsg, true);
      return emptyMsg;
    }
    const radiusLabel = formatDistanceSpoken(
      lastSearchRadiusMeters,
      settingsRef.current.language
    );
    const listSpoken = searchResults
      .slice(0, 5)
      .map(
        (p, i) =>
          `Option ${i + 1}: ${p.name}, ${formatDistanceSpoken(p.distanceMeters, settingsRef.current.language)} away`
      )
      .join('. ');
    const msg = navLocalized(
      settingsRef.current.language,
      `Nearby places within ${radiusLabel}: ${listSpoken}. Say Option 1 to select.`,
      `${radiusLabel} ಒಳಗಿನ ಹತ್ತಿರದ ಸ್ಥಳಗಳು: ${listSpoken}.`,
      `${radiusLabel} के भीतर पास के स्थान: ${listSpoken}।`
    );
    speakNav(msg, true);
    return msg;
  }, [lastSearchRadiusMeters, searchResults, speakNav]);

  const requestStartConfirmation = useCallback(
    (place: NavigationPlace) => {
      setPendingStartPlace(place);
      setStatus('confirming-start');
      const distText = formatDistanceSpoken(
        place.distanceMeters,
        settingsRef.current.language
      );
      speakNav(
        `Selected ${place.name}, about ${distText} away. Confirm starting walking navigation? Remember VisionMate is an assistive aid only and never detects obstacles or safe road crossings.`,
        true
      );
    },
    [speakNav]
  );

  const cancelStartConfirmation = useCallback(() => {
    setPendingStartPlace(null);
    setStatus(searchResults.length > 0 ? 'selecting' : 'idle');
    speakNav('Navigation start cancelled.', true);
  }, [searchResults.length, speakNav]);

  const handleLiveGpsUpdate = useCallback(
    async (fix: LocationFix) => {
      setCurrentLocation(fix);
      if (statusRef.current === 'gps-lost') {
        setStatus('navigating');
        setErrorMessage('');
        speakNav('GPS signal restored.', false);
      }
      scheduleGpsWatchdog();

      if (fix.accuracyMeters !== null && fix.accuracyMeters > 65) {
        const weakMsg = `Caution: GPS accuracy is weak (${fix.accuracyMeters} meters). Verify your position safely.`;
        setErrorMessage(weakMsg);
      }

      const route = routeRef.current;
      const dest = destRef.current;
      if (!route || !dest || statusRef.current !== 'navigating') return;

      const distToDest = haversineDistanceMeters(
        fix.latitude,
        fix.longitude,
        dest.latitude,
        dest.longitude
      );
      if (distToDest <= ARRIVAL_RADIUS_METERS) {
        clearGpsTimersAndWatch();
        setStatus('arrived');
        triggerHaptic('success');
        const arrivedMsg = navLocalized(
          settingsRef.current.language,
          `You have arrived near ${dest.name}. Remember to verify the exact entrance and surroundings safely.`,
          `ನೀವು ${dest.name} ಹತ್ತಿರ ತಲುಪಿದ್ದೀರಿ. ಸುತ್ತಮುತ್ತಲನ್ನು ಎಚ್ಚರಿಕೆಯಿಂದ ಪರಿಶೀಲಿಸಿ.`,
          `आप ${dest.name} के पास पहुँच गए हैं। कृपया प्रवेश द्वार और आसपास की सावधानीपूर्वक जाँच करें।`
        );
        speakNav(arrivedMsg, true);
        return;
      }

      // Check route deviation against polyline
      const accuracyBuffer = Math.min(25, fix.accuracyMeters ?? 10);
      const offRouteDist = distanceToPolylineMeters(
        fix.latitude,
        fix.longitude,
        route.polylinePoints
      );
      if (
        offRouteDist > ROUTE_DEVIATION_BASE_METERS + accuracyBuffer &&
        Date.now() - lastRerouteAtRef.current > 18000
      ) {
        lastRerouteAtRef.current = Date.now();
        speakNav(
          `Route deviation detected (${offRouteDist} meters off planned path). Recalculating walking route to ${dest.name}.`,
          true
        );
        try {
          const newRoute = await fetchWalkingRoute({
            originLat: fix.latitude,
            originLng: fix.longitude,
            destLat: dest.latitude,
            destLng: dest.longitude,
            destName: dest.name,
            language: settingsRef.current.language,
            accessToken: accessTokenRef.current,
          });
          setActiveRoute(newRoute);
          setCurrentStepIndex(0);
          lastMilestoneRef.current = '';
          if (newRoute.steps[0]) {
            speakNav(`Updated route ready. ${newRoute.steps[0].instruction}`, false);
          }
        } catch {
          speakNav(
            'Could not recalculate route due to network error. Please pause safely or check connection.',
            true
          );
        }
        return;
      }

      // Check progress toward active step end
      const sIdx = stepIdxRef.current;
      const step = route.steps[sIdx];
      if (!step) return;
      const distToStepEnd = haversineDistanceMeters(
        fix.latitude,
        fix.longitude,
        step.endLat,
        step.endLng
      );

      if (distToStepEnd <= STEP_COMPLETE_RADIUS_METERS && sIdx + 1 < route.steps.length) {
        const nextIdx = sIdx + 1;
        setCurrentStepIndex(nextIdx);
        lastMilestoneRef.current = '';
        triggerHaptic('medium');
        const nextStep = route.steps[nextIdx];
        speakNav(nextStep.instruction, false);
        return;
      }

      const nextStep = route.steps[sIdx + 1];
      if (nextStep && distToStepEnd <= 40 && lastMilestoneRef.current !== `${sIdx}:40`) {
        lastMilestoneRef.current = `${sIdx}:40`;
        speakNav(
          `In about ${distToStepEnd} meters, ${nextStep.instruction}`,
          false
        );
      }
    },
    [clearGpsTimersAndWatch, scheduleGpsWatchdog, speakNav, triggerHaptic]
  );

  const confirmAndStartNavigation = useCallback(
    async (
      placeOverride?: NavigationPlace
    ): Promise<{ ok: boolean; spokenMessage: string }> => {
      const target = placeOverride ?? pendingStartPlace;
      if (!target) {
        return { ok: false, spokenMessage: 'No destination selected yet.' };
      }

      setPendingStartPlace(null);
      setSelectedDestination(target);
      setErrorMessage('');

      let fix = currentLocation;
      if (!fix) {
        const locRes = await ensureLocationFix(false);
        if (!locRes.ok || !locRes.fix) {
          return { ok: false, spokenMessage: locRes.message };
        }
        fix = locRes.fix;
      }

      setStatus('searching');
      try {
        const route = await fetchWalkingRoute({
          originLat: fix.latitude,
          originLng: fix.longitude,
          destLat: target.latitude,
          destLng: target.longitude,
          destName: target.name,
          language: settingsRef.current.language,
          accessToken: accessTokenRef.current,
        });

        setActiveRoute(route);
        setCurrentStepIndex(0);
        setIsVoicePaused(false);
        pausedRef.current = false;
        lastMilestoneRef.current = '';
        setStatus('navigating');
        triggerHaptic('success');

        if (!isSimulationMode && permissionState === 'granted') {
          clearGpsTimersAndWatch();
          scheduleGpsWatchdog();
          watchSubRef.current = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.BestForNavigation,
              distanceInterval: 5,
              timeInterval: 3000,
            },
            (pos) => {
              handleLiveGpsUpdate({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracyMeters:
                  pos.coords.accuracy !== null
                    ? Math.round(pos.coords.accuracy)
                    : null,
                timestamp: pos.timestamp || Date.now(),
              });
            }
          );
        }

        const totalDist = formatDistanceSpoken(
          route.totalDistanceMeters,
          settingsRef.current.language
        );
        const totalTime = formatDurationSpoken(
          route.estimatedDurationSeconds,
          settingsRef.current.language
        );
        const firstStep = route.steps[0]?.instruction ?? '';
        let orientationCue = '';
        try {
          const bearingTargetLat = route.steps[0]?.endLat ?? target.latitude;
          const bearingTargetLng = route.steps[0]?.endLng ?? target.longitude;
          const targetBearing = calculateBearingDegrees(
            fix.latitude,
            fix.longitude,
            bearingTargetLat,
            bearingTargetLng
          );
          let headingDeg: number | null = null;
          if (Platform.OS !== 'web' && !isSimulationMode) {
            const headingObj = await Location.getHeadingAsync().catch(() => null);
            headingDeg =
              headingObj && headingObj.trueHeading >= 0
                ? headingObj.trueHeading
                : headingObj && headingObj.magHeading >= 0
                  ? headingObj.magHeading
                  : null;
          }
          orientationCue = formatCompassOrientationCue(
            targetBearing,
            headingDeg,
            settingsRef.current.language
          );
        } catch {
          orientationCue = '';
        }

        const msg = `${navLocalized(
          settingsRef.current.language,
          `Walking navigation started to ${target.name}. Total distance ${totalDist}, ${totalTime}.`,
          `${target.name} ಗೆ ನಡಿಗೆ ನ್ಯಾವಿಗೇಷನ್ ಪ್ರಾರಂಭವಾಗಿದೆ. ಒಟ್ಟು ದೂರ ${totalDist}, ${totalTime}.`,
          `${target.name} के लिए पैदल नेविगेशन शुरू हो गया है। कुल दूरी ${totalDist}, ${totalTime}।`
        )} ${orientationCue} ${firstStep} ${route.safetyDisclaimer}`.trim();
        speakNav(msg, true);
        return { ok: true, spokenMessage: msg };
      } catch (err) {
        setStatus('selecting');
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to calculate walking route right now.';
        setErrorMessage(msg);
        triggerHaptic('error');
        speakNav(msg, true);
        return { ok: false, spokenMessage: msg };
      }
    },
    [
      clearGpsTimersAndWatch,
      currentLocation,
      ensureLocationFix,
      handleLiveGpsUpdate,
      isSimulationMode,
      pendingStartPlace,
      permissionState,
      scheduleGpsWatchdog,
      speakNav,
      triggerHaptic,
    ]
  );

  const pauseVoiceInstructions = useCallback(() => {
    stopSpeech();
    setIsVoicePaused(true);
    pausedRef.current = true;
    if (statusRef.current === 'navigating') {
      setStatus('paused');
    }
    const msg = navLocalized(
      settingsRef.current.language,
      'Navigation instructions paused. Say Resume navigation or tap Resume when ready.',
      'ನ್ಯಾವಿಗೇಷನ್ ಸೂಚನೆಗಳನ್ನು ವಿರಾಮಗೊಳಿಸಲಾಗಿದೆ.',
      'नेविगेशन निर्देश रोके गए हैं।'
    );
    setLastInstructionText(msg);
    if (settingsRef.current.voiceFeedbackEnabled) {
      speakText(msg, {
        language: settingsRef.current.language,
        rate: settingsRef.current.speechRate,
        volume: settingsRef.current.speechVolume ?? 1,
        interrupt: true,
      });
    }
    return msg;
  }, []);

  const resumeVoiceInstructions = useCallback(() => {
    setIsVoicePaused(false);
    pausedRef.current = false;
    if (statusRef.current === 'paused') {
      setStatus('navigating');
    }
    const route = routeRef.current;
    const step = route?.steps[stepIdxRef.current];
    const msg = step
      ? `Resuming navigation. ${step.instruction}`
      : 'Navigation voice instructions resumed.';
    speakNav(msg, true);
    return msg;
  }, [speakNav]);

  const repeatLastInstruction = useCallback(() => {
    const route = routeRef.current;
    const fallbackStep = route?.steps[stepIdxRef.current]?.instruction;
    const msg =
      lastInstructionText ||
      fallbackStep ||
      'No navigation instruction has been spoken yet.';
    speakNav(msg, true);
    return msg;
  }, [lastInstructionText, speakNav]);

  const stopNavigationImmediately = useCallback(() => {
    clearGpsTimersAndWatch();
    setShowStopConfirm(false);
    setActiveRoute(null);
    setSelectedDestination(null);
    setPendingStartPlace(null);
    setCurrentStepIndex(0);
    setIsVoicePaused(false);
    setIsSimulationMode(false);
    setStatus('idle');
    const msg = navLocalized(
      settingsRef.current.language,
      'Navigation stopped.',
      'ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಲಾಗಿದೆ.',
      'नेविगेशन बंद कर दिया गया है।'
    );
    speakNav(msg, true);
    return msg;
  }, [clearGpsTimersAndWatch, speakNav]);

  const getHowFarMessage = useCallback((): string => {
    const route = routeRef.current;
    const dest = destRef.current;
    const fix = currentLocation;
    if (!route || !dest) {
      return 'No active destination right now. Search for a destination first.';
    }
    const dist = fix
      ? haversineDistanceMeters(
          fix.latitude,
          fix.longitude,
          dest.latitude,
          dest.longitude
        )
      : route.totalDistanceMeters;
    const remainingSecs = Math.max(30, Math.round(dist / 1.15));
    const currentStep = route.steps[stepIdxRef.current];
    return `You are about ${formatDistanceSpoken(dist, settingsRef.current.language)} from ${dest.name}, ${formatDurationSpoken(remainingSecs, settingsRef.current.language)} walking.${currentStep ? ` Current step: ${currentStep.instruction}` : ''}`;
  }, [currentLocation]);

  // --- Safe Indoor Simulation Controls (for testing before real-world outdoor trials) ---
  const startSimulatedSession = useCallback(async () => {
    clearGpsTimersAndWatch();
    setErrorMessage('');
    setIsSimulationMode(true);
    const baseFix: LocationFix = {
      latitude: 15.3647,
      longitude: 75.124,
      accuracyMeters: 8,
      timestamp: Date.now(),
    };
    setCurrentLocation(baseFix);
    setCurrentAreaLabel('Simulated Urban Block (Dharwad/Demo)');
    const simPlaces = buildSimulatedPlaces(
      baseFix.latitude,
      baseFix.longitude,
      'hospital'
    );
    setSearchResults(simPlaces);
    const dest = simPlaces[0];
    const simRoute = buildSimulatedWalkingRoute(
      baseFix.latitude,
      baseFix.longitude,
      dest.latitude,
      dest.longitude,
      dest.name,
      settingsRef.current.language
    );
    setSelectedDestination(dest);
    setActiveRoute(simRoute);
    setCurrentStepIndex(0);
    setIsVoicePaused(false);
    setStatus('navigating');
    const msg = `Indoor route simulation started toward ${dest.name}, ${formatDistanceSpoken(simRoute.totalDistanceMeters, settingsRef.current.language)}. ${simRoute.steps[0]?.instruction ?? ''}`;
    speakNav(msg, true);
    return msg;
  }, [clearGpsTimersAndWatch, speakNav]);

  const simulateNextStep = useCallback(() => {
    const route = routeRef.current;
    const dest = destRef.current;
    if (!route || !dest) {
      const msg = 'Start a route or simulation first to step forward.';
      speakNav(msg, true);
      return msg;
    }
    const nextIdx = stepIdxRef.current + 1;
    if (nextIdx >= route.steps.length) {
      setStatus('arrived');
      setCurrentLocation({
        latitude: dest.latitude,
        longitude: dest.longitude,
        accuracyMeters: 6,
        timestamp: Date.now(),
      });
      const arrived = `Simulated arrival near ${dest.name}. Always check entrances and traffic safely.`;
      speakNav(arrived, true);
      return arrived;
    }
    const step = route.steps[nextIdx];
    setCurrentStepIndex(nextIdx);
    setCurrentLocation({
      latitude: step.startLat,
      longitude: step.startLng,
      accuracyMeters: 7,
      timestamp: Date.now(),
    });
    speakNav(step.instruction, true);
    return step.instruction;
  }, [speakNav]);

  const simulateOffRouteDeviation = useCallback(() => {
    const route = routeRef.current;
    const fix = currentLocation;
    if (!route || !fix) return 'Start navigation first.';
    // Shift ~90 meters east to simulate stepping off the planned route
    const deviatedFix: LocationFix = {
      latitude: fix.latitude,
      longitude: fix.longitude + 0.0009,
      accuracyMeters: 8,
      timestamp: Date.now(),
    };
    lastRerouteAtRef.current = 0;
    handleLiveGpsUpdate(deviatedFix);
    return 'Simulated 90 meter route deviation.';
  }, [currentLocation, handleLiveGpsUpdate]);

  const simulateGpsLoss = useCallback(() => {
    setStatus('gps-lost');
    const msg =
      'Simulated GPS signal loss. Please pause walking in a safe spot until GPS signal returns.';
    setErrorMessage(msg);
    speakNav(msg, true);
    return msg;
  }, [speakNav]);

  const openDeviceSettings = useCallback(() => {
    if (Platform.OS !== 'web') {
      Linking.openSettings().catch(() => {});
    }
  }, []);

  const speakSafetyDisclaimer = useCallback(() => {
    const lang = settingsRef.current.language;
    const disclaimer = ASSISTIVE_NAVIGATION_DISCLAIMER.message[lang];
    speakNav(disclaimer, true);
    saveNavDisclaimerSpoken(true).catch(() => {});
    return disclaimer;
  }, [speakNav]);

  const ensureSafetyDisclaimerSpoken = useCallback(async (): Promise<void> => {
    const alreadySpoken = await loadNavDisclaimerSpoken();
    if (!alreadySpoken) {
      speakSafetyDisclaimer();
    }
  }, [speakSafetyDisclaimer]);

  return {
    permissionState,
    status,
    currentLocation,
    currentAreaLabel,
    searchResults,
    selectedDestination,
    pendingStartPlace,
    activeRoute,
    currentStepIndex,
    isVoicePaused,
    showStopConfirm,
    setShowStopConfirm,
    isSimulationMode,
    lastInstructionText,
    errorMessage,
    clarificationPrompt,
    lastSearchRadiusMeters,
    wasRadiusExpanded,
    ensureLocationFix,
    searchDestinations,
    repeatNearbyPlaces,
    requestStartConfirmation,
    cancelStartConfirmation,
    confirmAndStartNavigation,
    pauseVoiceInstructions,
    resumeVoiceInstructions,
    repeatLastInstruction,
    stopNavigationImmediately,
    getHowFarMessage,
    startSimulatedSession,
    simulateNextStep,
    simulateOffRouteDeviation,
    simulateGpsLoss,
    openDeviceSettings,
    speakSafetyDisclaimer,
    ensureSafetyDisclaimerSpoken,
  };
}

