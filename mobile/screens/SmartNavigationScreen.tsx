import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ASSISTIVE_NAVIGATION_DISCLAIMER, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility, useSmartNavigation, useVoiceCommands } from '@/hooks';
import {
  PLACE_CATEGORIES,
  formatDistanceSpoken,
  formatDurationSpoken,
  inferCategoryAndQueryFromSpeech,
  safeGoBack,
} from '@/services';
import {
  AccessibleButton,
  AccessibleInput,
  AccessibleScreen,
  AccessibleText,
  ConfirmDialog,
  SafetyNoticeBanner,
  SmartMapView,
} from '@/components';
import { PlaceCategory } from '@/types';

/**
 * Smart Voice Navigation screen for blind and low-vision users.
 * Combines GPS location detection, accessible destination search (OSM/OSRM or Google Maps via backend),
 * spoken turn-by-turn walking guidance, confirmation dialogs, and a safe indoor route simulator.
 */
export function SmartNavigationScreen() {
  const { palette, settings, announce, scaleFont, triggerHaptic } =
    useAccessibility();
  const { registerScreenActions } = useVoiceCommands();

  const {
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
  } = useSmartNavigation();

  const [queryText, setQueryText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    PlaceCategory | undefined
  >(undefined);
  const [simulatorExpanded, setSimulatorExpanded] = useState(false);

  const navRef = useRef({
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
    lastInstructionText,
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
    language: settings.language,
  });

  navRef.current = {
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
    lastInstructionText,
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
    language: settings.language,
  };

  useEffect(() => {
    registerScreenActions('navigation', {
      describeScreen: () => {
        const s = navRef.current;
        if (s.activeRoute && s.selectedDestination) {
          return `Smart Voice Navigation. Navigating to ${s.selectedDestination.name}. ${s.lastInstructionText || s.getHowFarMessage()} You can say: Repeat the last direction, Pause navigation, How far is my destination, or Stop navigation.`;
        }
        return 'You are on Smart Voice Navigation. Say commands like Take me to the nearest hospital, Find the nearest bus stop, Navigate to my college, Where am I now, or Go back.';
      },
      navFindPlace: async (rawQuery?: string) => {
        const cleaned = (rawQuery ?? '').trim();
        if (cleaned) {
          setQueryText(cleaned);
        }
        const inferred = inferCategoryAndQueryFromSpeech(cleaned);
        if (inferred.category) {
          setSelectedCategory(inferred.category);
        }
        const res = await navRef.current.searchDestinations(
          cleaned,
          inferred.category
        );
        return {
          success: res.ok,
          spokenMessage: res.spokenMessage,
          alreadySpoken: true,
        };
      },
      navRepeatNearby: async () => {
        const msg = navRef.current.repeatNearbyPlaces();
        return {
          success: navRef.current.searchResults.length > 0,
          spokenMessage: msg,
          alreadySpoken: true,
        };
      },
      navSelectOption: async (optionIndex: number) => {
        const list = navRef.current.searchResults;
        if (!list.length) {
          return {
            success: false,
            spokenMessage:
              'There are no search results yet. Say Take me to the nearest hospital or search for a place first.',
            errorCode: 'action_failed',
          };
        }
        const idx = optionIndex - 1;
        if (idx < 0 || idx >= list.length) {
          return {
            success: false,
            spokenMessage: `Please choose an option number between 1 and ${list.length}.`,
            errorCode: 'action_failed',
          };
        }
        const chosen = list[idx];
        navRef.current.requestStartConfirmation(chosen);
        const distLabel = formatDistanceSpoken(
          chosen.distanceMeters,
          navRef.current.language
        );
        return {
          success: true,
          spokenMessage: `Selected ${chosen.name}, about ${distLabel} away. Assistive GPS guidance only; use your white cane or guide dog. Say yes to confirm and start walking navigation, or say no to cancel.`,
          alreadySpoken: true,
        };
      },
      navConfirmStart: async () => {
        const res = await navRef.current.confirmAndStartNavigation();
        return {
          success: res.ok,
          spokenMessage: res.spokenMessage,
          alreadySpoken: res.ok,
        };
      },
      navCancelStart: async () => {
        navRef.current.cancelStartConfirmation();
        return {
          success: true,
          spokenMessage: 'Navigation start cancelled.',
          alreadySpoken: true,
        };
      },
      navHasPendingStart: () => Boolean(navRef.current.pendingStartPlace),
      navRepeatInstruction: async () => {
        const msg = navRef.current.repeatLastInstruction();
        return {
          success: Boolean(navRef.current.activeRoute),
          spokenMessage: msg,
          alreadySpoken: true,
        };
      },
      navPause: async () => {
        const msg = navRef.current.pauseVoiceInstructions();
        return { success: true, spokenMessage: msg, alreadySpoken: true };
      },
      navResume: async () => {
        const msg = navRef.current.resumeVoiceInstructions();
        return { success: true, spokenMessage: msg, alreadySpoken: true };
      },
      navStop: async () => {
        const msg = navRef.current.stopNavigationImmediately();
        return { success: true, spokenMessage: msg, alreadySpoken: true };
      },
      navHasActiveRoute: () =>
        Boolean(
          navRef.current.activeRoute &&
            (navRef.current.status === 'navigating' ||
              navRef.current.status === 'paused' ||
              navRef.current.status === 'gps-lost')
        ),
      navWhereAmI: async () => {
        const locRes = await navRef.current.ensureLocationFix(true);
        return {
          success: locRes.ok,
          spokenMessage: locRes.message,
          alreadySpoken: true,
          errorCode: locRes.ok ? undefined : 'permission_denied',
        };
      },
      navHowFar: async () => {
        const msg = navRef.current.getHowFarMessage();
        announce(msg);
        return {
          success: Boolean(navRef.current.activeRoute),
          spokenMessage: msg,
          alreadySpoken: true,
        };
      },
      navSimulateStep: async () => {
        if (!navRef.current.activeRoute) {
          const msg = await navRef.current.startSimulatedSession();
          return { success: true, spokenMessage: msg, alreadySpoken: true };
        }
        const msg = navRef.current.simulateNextStep();
        return { success: true, spokenMessage: msg, alreadySpoken: true };
      },
    });
  }, [announce, registerScreenActions]);

  useEffect(() => {
    void ensureSafetyDisclaimerSpoken();
  }, [ensureSafetyDisclaimerSpoken]);

  const isActiveGuidance =
    status === 'navigating' || status === 'paused' || status === 'gps-lost';

  const currentStep =
    activeRoute && activeRoute.steps[currentStepIndex]
      ? activeRoute.steps[currentStepIndex]
      : null;

  const handleManualSearch = () => {
    triggerHaptic('light');
    void searchDestinations(queryText, selectedCategory);
  };

  const handleCategoryPress = (category: PlaceCategory) => {
    triggerHaptic('light');
    const nextCat = selectedCategory === category ? undefined : category;
    setSelectedCategory(nextCat);
    if (nextCat) {
      const catMeta = PLACE_CATEGORIES.find((c) => c.id === nextCat);
      void searchDestinations(queryText || catMeta?.label || nextCat, nextCat);
    }
  };

  const statusBadgeText = (() => {
    switch (status) {
      case 'locating':
        return 'Detecting GPS location...';
      case 'searching':
        return 'Searching destinations & walking route...';
      case 'selecting':
        return searchResults.length
          ? `${searchResults.length} destination options ready`
          : 'GPS ready';
      case 'navigating':
        return isSimulationMode
          ? 'Simulated Navigation Active'
          : 'Walking Navigation Active';
      case 'paused':
        return 'Voice Guidance Paused';
      case 'gps-lost':
        return 'GPS Signal Lost or Weak';
      case 'arrived':
        return 'Arrived Near Destination';
      case 'error':
        return 'Action Needs Attention';
      default:
        return 'Tap Where Am I? or search a place';
    }
  })();

  return (
    <AccessibleScreen title="Smart Voice Navigation">
      <View style={styles.topRow}>
        <AccessibleButton
          label="Back"
          icon="arrow-back-outline"
          variant="outline"
          fullWidth={false}
          onPress={() => safeGoBack('/dashboard', '/navigation')}
          accessibilityLabel="Go back to previous screen"
        />
        <AccessibleButton
          label={
            settings.language === 'kn'
              ? 'ನಾನು ಎಲ್ಲಿದ್ದೇನೆ?'
              : settings.language === 'hi'
                ? 'मैं कहाँ हूँ?'
                : 'Where Am I?'
          }
          icon="locate-outline"
          variant="secondary"
          fullWidth={false}
          onPress={() => {
            triggerHaptic('light');
            void ensureLocationFix(true);
          }}
          accessibilityLabel="Announce current GPS location"
          accessibilityHint="Requests GPS permission if needed and speaks your current area and accuracy"
        />
      </View>

      {/* Immediate single-tap stop when navigation is running */}
      {isActiveGuidance ? (
        <AccessibleButton
          label={
            settings.language === 'kn'
              ? 'ನ್ಯಾವಿಗೇಷನ್ ತಕ್ಷಣ ನಿಲ್ಲಿಸಿ'
              : settings.language === 'hi'
                ? 'नेविगेशन तुरंत रोकें'
                : 'Emergency Stop Navigation'
          }
          icon="stop-circle-outline"
          variant="danger"
          onPress={() => {
            triggerHaptic('error');
            stopNavigationImmediately();
          }}
          accessibilityLabel="Emergency stop navigation immediately"
          accessibilityHint="Immediately halts spoken directions and clears the active walking route"
        />
      ) : null}

      <SafetyNoticeBanner
        tone="warning"
        title={ASSISTIVE_NAVIGATION_DISCLAIMER.title[settings.language]}
        message={ASSISTIVE_NAVIGATION_DISCLAIMER.message[settings.language]}
      />
      <AccessibleButton
        label={
          settings.language === 'kn'
            ? 'ಸುರಕ್ಷತಾ ಸೂಚನೆ ಕೇಳಿ'
            : settings.language === 'hi'
              ? 'सुरक्षा चेतावनी सुनें'
              : 'Hear Assistive Navigation Disclaimer'
        }
        icon="volume-high-outline"
        variant="outline"
        onPress={() => {
          triggerHaptic('light');
          speakSafetyDisclaimer();
        }}
        accessibilityLabel="Hear Assistive Navigation Disclaimer"
        accessibilityHint="Reads the full mobility and white cane safety disclaimer aloud"
        style={styles.disclaimerBtn}
      />

      {/* Current GPS Location & Accuracy Status */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor:
              status === 'gps-lost' || permissionState === 'denied' || permissionState === 'blocked'
                ? palette.danger
                : palette.border,
          },
        ]}
      >
        <View style={styles.cardHeader}>
          <Ionicons
            name="navigate-circle-outline"
            size={scaleFont(22)}
            color={palette.primary}
          />
          <AccessibleText variant="heading" style={styles.flexText}>
            {settings.language === 'kn'
              ? 'ಪ್ರಸ್ತುತ ಸ್ಥಳ'
              : settings.language === 'hi'
                ? 'वर्तमान स्थान'
                : 'Current Location'}
          </AccessibleText>
        </View>

        <AccessibleText variant="body" tone="primary" accessibilityLiveRegion="polite">
          {currentAreaLabel}
        </AccessibleText>

        <AccessibleText variant="caption" tone="secondary">
          {statusBadgeText}
          {currentLocation?.accuracyMeters
            ? ` • Accuracy ±${Math.round(currentLocation.accuracyMeters)} m`
            : ''}
        </AccessibleText>

        {(permissionState === 'denied' || permissionState === 'blocked') && (
          <View style={styles.permissionBox}>
            <AccessibleText variant="body" tone="danger" bold>
              Location permission is {permissionState}. Grant location access to detect your starting position.
            </AccessibleText>
            <AccessibleButton
              label="Open Device Settings"
              icon="settings-outline"
              variant="outline"
              onPress={openDeviceSettings}
              accessibilityHint="Opens Android or device settings so you can allow Location permission"
            />
          </View>
        )}
      </View>

      {/* Live / Error / Clarification Announcements */}
      {errorMessage ? (
        <View
          accessibilityLiveRegion="assertive"
          style={[
            styles.alertBox,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.danger },
          ]}
        >
          <AccessibleText variant="body" tone="danger" bold>
            {errorMessage}
          </AccessibleText>
        </View>
      ) : null}

      {clarificationPrompt ? (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.alertBox,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.warning },
          ]}
        >
          <AccessibleText variant="body" tone="primary" bold>
            {clarificationPrompt}
          </AccessibleText>
        </View>
      ) : null}

      {/* Active Turn-by-Turn Spoken Guidance */}
      {(activeRoute || status === 'arrived') && (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.card,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.primary,
              borderWidth: 2,
            },
          ]}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name={isVoicePaused ? 'pause-circle-outline' : 'walk-outline'}
              size={scaleFont(24)}
              color={palette.primary}
            />
            <AccessibleText variant="heading" style={styles.flexText}>
              {selectedDestination
                ? `To ${selectedDestination.name}`
                : 'Active Walking Route'}
            </AccessibleText>
          </View>

          {activeRoute ? (
            <AccessibleText variant="caption" tone="accent" bold>
              Total: {formatDistanceSpoken(activeRoute.totalDistanceMeters, settings.language)} •{' '}
              {formatDurationSpoken(activeRoute.estimatedDurationSeconds, settings.language)} • Step{' '}
              {Math.min(currentStepIndex + 1, activeRoute.steps.length)} of{' '}
              {activeRoute.steps.length}
            </AccessibleText>
          ) : null}

          <AccessibleText variant="subheading" tone="primary" bold>
            {currentStep?.instruction ||
              lastInstructionText ||
              'Follow active guidance instructions carefully.'}
          </AccessibleText>

          <View style={styles.controlsGrid}>
            <AccessibleButton
              label="Repeat Direction"
              icon="repeat-outline"
              variant="secondary"
              onPress={() => {
                triggerHaptic('light');
                repeatLastInstruction();
              }}
              accessibilityLabel="Repeat the last navigation direction"
            />

            <View style={styles.twoColRow}>
              <AccessibleButton
                label={isVoicePaused ? 'Resume Voice' : 'Pause Voice'}
                icon={isVoicePaused ? 'play-outline' : 'pause-outline'}
                variant="outline"
                fullWidth={false}
                style={styles.halfBtn}
                onPress={() => {
                  triggerHaptic('light');
                  if (isVoicePaused) {
                    resumeVoiceInstructions();
                  } else {
                    pauseVoiceInstructions();
                  }
                }}
              />
              <AccessibleButton
                label="How Far?"
                icon="resize-outline"
                variant="outline"
                fullWidth={false}
                style={styles.halfBtn}
                onPress={() => {
                  triggerHaptic('light');
                  announce(getHowFarMessage());
                }}
              />
            </View>

            <AccessibleButton
              label="Stop Navigation"
              icon="close-circle-outline"
              variant="danger"
              onPress={() => setShowStopConfirm(true)}
              accessibilityHint="Asks for confirmation before stopping active navigation"
            />
          </View>
        </View>
      )}

      {/* Destination Search & Quick Place Categories */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <AccessibleText variant="heading">
          {settings.language === 'kn'
            ? 'ಗಮ್ಯಸ್ಥಾನ ಹುಡುಕಿ'
            : settings.language === 'hi'
              ? 'गंतव्य खोजें'
              : 'Find a Destination'}
        </AccessibleText>

        <AccessibleInput
          label="Destination or nearby place"
          value={queryText}
          onChangeText={setQueryText}
          placeholder="e.g. nearest hospital, bus stop, railway station"
          leftIcon="search-outline"
          returnKeyType="search"
          onSubmitEditing={handleManualSearch}
        />

        <AccessibleButton
          label="Search Nearby Places"
          icon="search-outline"
          variant="primary"
          loading={status === 'searching'}
          onPress={handleManualSearch}
        />

        <AccessibleText variant="label" tone="secondary" style={styles.chipLabel}>
          {settings.language === 'kn'
            ? 'ತ್ವರಿತ ವರ್ಗಗಳು'
            : settings.language === 'hi'
              ? 'त्वरित श्रेणियां'
              : 'Quick Categories'}
        </AccessibleText>
        <View style={styles.chipWrap}>
          {PLACE_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => handleCategoryPress(cat.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Search nearest ${cat.label}`}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: active
                      ? palette.primary
                      : pressed
                        ? palette.surfaceElevated
                        : palette.background,
                    borderColor: active ? palette.primary : palette.border,
                  },
                ]}
              >
                <Ionicons
                  name={cat.icon as keyof typeof Ionicons.glyphMap}
                  size={scaleFont(18)}
                  color={active ? palette.primaryText : palette.textPrimary}
                />
                <AccessibleText
                  variant="caption"
                  tone={active ? 'onPrimary' : 'primary'}
                  bold={active}
                >
                  {cat.label}
                </AccessibleText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Numbered Search Results List */}
      {searchResults.length > 0 && (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <AccessibleText variant="heading">
            {settings.language === 'kn'
              ? `ಗಮ್ಯಸ್ಥಾನ ಆಯ್ಕೆಮಾಡಿ (${searchResults.length})`
              : settings.language === 'hi'
                ? `गंतव्य चुनें (${searchResults.length})`
                : `Select a Destination (${searchResults.length})`}
          </AccessibleText>
          <AccessibleText variant="caption" tone="accent" bold>
            {wasRadiusExpanded
              ? `Expanded search radius: ${formatDistanceSpoken(lastSearchRadiusMeters, settings.language)}`
              : `Nearby search radius: ${formatDistanceSpoken(lastSearchRadiusMeters, settings.language)}`}
          </AccessibleText>
          <AccessibleText variant="caption" tone="secondary">
            Tap a result or say &quot;Option 1&quot; to review before starting guidance.
          </AccessibleText>

          {searchResults.map((place, index) => {
            const num = index + 1;
            const distText = formatDistanceSpoken(
              place.distanceMeters,
              settings.language
            );
            const walkText = formatDurationSpoken(
              Math.round(place.distanceMeters / 1.15),
              settings.language
            );
            const isSelected = selectedDestination?.id === place.id;
            return (
              <Pressable
                key={place.id}
                onPress={() => requestStartConfirmation(place)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Option ${num}: ${place.name}, ${place.address}, about ${distText}, ${walkText}. Double tap to confirm route.`}
                style={({ pressed }) => [
                  styles.resultItem,
                  {
                    backgroundColor: pressed
                      ? palette.surfaceElevated
                      : palette.background,
                    borderColor: isSelected ? palette.primary : palette.border,
                  },
                ]}
              >
                <AccessibleText variant="subheading" tone="primary" bold>
                  {num}. {place.name}
                </AccessibleText>
                <AccessibleText variant="caption" tone="secondary">
                  {place.address}
                </AccessibleText>
                <AccessibleText variant="caption" tone="accent" bold>
                  {distText} • {walkText}
                </AccessibleText>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Map View (Visual + Screen-Reader Summary) */}
      <SmartMapView
        currentLocation={currentLocation}
        destination={selectedDestination}
        route={activeRoute}
        nearbyPlaces={searchResults}
        onRecenterLocation={() => {
          void ensureLocationFix();
        }}
      />

      {/* Safe Indoor Route Simulator */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Pressable
          onPress={() => setSimulatorExpanded((prev) => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded: simulatorExpanded }}
          accessibilityLabel="Safe indoor route simulator"
          accessibilityHint="Expand or collapse simulated walking tests before real-world outdoor trials"
          style={styles.simulatorHeader}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name="flask-outline"
              size={scaleFont(20)}
              color={palette.secondary}
            />
            <AccessibleText variant="heading">
              {settings.language === 'kn'
                ? 'ಸುರಕ್ಷಿತ ಮಾರ್ಗ ಸಿಮ್ಯುಲೇಟರ್'
                : settings.language === 'hi'
                  ? 'सुरक्षित मार्ग सिम्युलेटर'
                  : 'Safe Route Simulator'}
            </AccessibleText>
          </View>
          <Ionicons
            name={simulatorExpanded ? 'chevron-up-outline' : 'chevron-down-outline'}
            size={scaleFont(22)}
            color={palette.textSecondary}
          />
        </Pressable>

        {simulatorExpanded ? (
          <View style={styles.controlsGrid}>
            <AccessibleText variant="caption" tone="secondary">
              Use simulated routes indoors or with a sighted supervisor before outdoor trials.
            </AccessibleText>
            <AccessibleButton
              label="Start Hospital Simulation"
              icon="play-circle-outline"
              variant="secondary"
              onPress={() => {
                triggerHaptic('medium');
                void startSimulatedSession();
              }}
            />
            <AccessibleButton
              label="Simulate Next Turn"
              icon="arrow-forward-circle-outline"
              variant="outline"
              onPress={() => {
                triggerHaptic('light');
                simulateNextStep();
              }}
            />
            <AccessibleButton
              label="Simulate Off-Route Deviation"
              icon="git-branch-outline"
              variant="outline"
              onPress={() => {
                triggerHaptic('error');
                simulateOffRouteDeviation();
              }}
            />
            <AccessibleButton
              label="Simulate GPS Signal Loss"
              icon="warning-outline"
              variant="outline"
              onPress={() => {
                triggerHaptic('error');
                simulateGpsLoss();
              }}
            />
          </View>
        ) : null}
      </View>

      {/* Start Navigation Confirmation Dialog */}
      <ConfirmDialog
        visible={Boolean(pendingStartPlace)}
        title={
          settings.language === 'kn'
            ? 'ನಡಿಗೆ ಮಾರ್ಗದರ್ಶನ ಪ್ರಾರಂಭಿಸವೇ?'
            : settings.language === 'hi'
              ? 'पैदल मार्गदर्शन शुरू करें?'
              : 'Start Walking Guidance?'
        }
        message={
          pendingStartPlace
            ? `${
                settings.language === 'kn'
                  ? `${pendingStartPlace.name} ಗೆ ನ್ಯಾವಿಗೇಟ್ ಮಾಡಿ`
                  : settings.language === 'hi'
                    ? `${pendingStartPlace.name} के लिए नेविगेट करें`
                    : `Navigate to ${pendingStartPlace.name}`
              } (${formatDistanceSpoken(
                pendingStartPlace.distanceMeters,
                settings.language
              )}, ${formatDurationSpoken(
                Math.round(pendingStartPlace.distanceMeters / 1.15),
                settings.language
              )}). ${
                settings.language === 'kn'
                  ? 'GPS ಅಡೆತಡೆಗಳನ್ನು ಅಥವಾ ರಸ್ತೆ ದಾಟುವ ಸುರಕ್ಷತೆಯನ್ನು ಪತ್ತೆಹಚ್ಚುವುದಿಲ್ಲ. ಯಾವಾಗಲೂ ಬಿಳಿ ಕೋಲು ಬಳಸಿ.'
                  : settings.language === 'hi'
                    ? 'GPS बाधाओं या सड़क पार करने की सुरक्षा का पता नहीं लगा सकता। हमेशा सफेद छड़ी या गाइड डॉग का उपयोग करें।'
                    : 'GPS cannot detect obstacles or tell when it is safe to cross roads. Always use your white cane or guide dog.'
              }`
            : ''
        }
        confirmLabel={
          settings.language === 'kn'
            ? 'ಪ್ರಾರಂಭಿಸಿ'
            : settings.language === 'hi'
              ? 'नेविगेशन शुरू करें'
              : 'Start Navigation'
        }
        cancelLabel={
          settings.language === 'kn'
            ? 'ರದ್ದುಮಾಡಿ'
            : settings.language === 'hi'
              ? 'रद्द करें'
              : 'Cancel'
        }
        onConfirm={() => {
          void confirmAndStartNavigation();
        }}
        onCancel={cancelStartConfirmation}
      />

      {/* Stop Navigation Confirmation Dialog */}
      <ConfirmDialog
        visible={showStopConfirm}
        title={
          settings.language === 'kn'
            ? 'ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸವೇ?'
            : settings.language === 'hi'
              ? 'नेविगेशन रोकें?'
              : 'Stop Navigation?'
        }
        message={
          settings.language === 'kn'
            ? 'ನಡಿಗೆಯ ಧ್ವನಿ ಸೂಚನೆಗಳನ್ನು ನಿಲ್ಲಿಸಿ ಮಾರ್ಗವನ್ನು ತೆರವುಗೊಳಿಸಲು ನೀವು ಖಚಿತವಾಗಿ ಬಯಸುವಿರಾ?'
            : settings.language === 'hi'
              ? 'क्या आप वाकई पैदल दिशा-निर्देश रोकना और यह मार्ग हटाना चाहते हैं?'
              : 'Are you sure you want to stop spoken walking directions and clear this route?'
        }
        confirmLabel={
          settings.language === 'kn'
            ? 'ನಿಲ್ಲಿಸಿ'
            : settings.language === 'hi'
              ? 'नेविगेशन रोकें'
              : 'Stop Navigation'
        }
        cancelLabel={
          settings.language === 'kn'
            ? 'ಮುಂದುವರಿಸಿ'
            : settings.language === 'hi'
              ? 'जारी रखें'
              : 'Keep Navigating'
        }
        destructive
        onConfirm={() => {
          stopNavigationImmediately();
        }}
        onCancel={() => setShowStopConfirm(false)}
      />
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  disclaimerBtn: {
    marginBottom: SPACING.xs,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  flexText: {
    flex: 1,
  },
  permissionBox: {
    marginTop: SPACING.xs,
    gap: SPACING.sm,
  },
  alertBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    padding: SPACING.md,
  },
  controlsGrid: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  halfBtn: {
    flex: 1,
  },
  chipLabel: {
    marginTop: SPACING.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
  },
  resultItem: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    padding: SPACING.md,
    gap: 2,
  },
  simulatorHeader: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
