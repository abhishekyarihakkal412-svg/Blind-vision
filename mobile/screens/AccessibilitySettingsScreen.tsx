import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import {
  FONT_SCALE_OPTIONS,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
  SPEECH_RATE_OPTIONS,
  SUPPORTED_LANGUAGES,
} from '@/constants';
import { useAccessibility, useAuth, useVoiceCommands } from '@/hooks';
import {
  checkMicrophonePermission,
  isDoublePressOpenShortcutSupported,
  isVolumeShortcutNativeAvailable,
  safeGoBack,
} from '@/services';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleSwitchRow,
  AccessibleText,
  ConfirmDialog,
  EmergencyContactsSection,
  LanguageSelector,
} from '@/components';
import { ThemeMode } from '@/types';

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: 'dark', label: 'Dark Navy', icon: 'moon-outline' },
  { value: 'light', label: 'Light', icon: 'sunny-outline' },
  { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

/**
 * Accessibility Settings Screen.
 * Persists theme, high contrast, font size scale, language, voice feedback,
 * speech rate, haptics, and reduce-motion preferences immediately.
 */
export function AccessibilitySettingsScreen() {
  const {
    palette,
    settings,
    isScreenReaderActive,
    updateSettings,
    resetSettings,
    announce,
    stopSpeaking,
    triggerHaptic,
    scaleFont,
  } = useAccessibility();
  const { resetOnboarding } = useAuth();
  const { registerScreenActions } = useVoiceCommands();
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [cameraPermission] = useCameraPermissions();
  const [micGranted, setMicGranted] = useState<boolean | null>(null);
  const [locationGranted, setLocationGranted] = useState<boolean | null>(null);

  const refreshPermissions = useCallback(async () => {
    const mic = await checkMicrophonePermission().catch(() => null);
    setMicGranted(mic === null ? null : mic === 'granted');
    const loc = await Location.getForegroundPermissionsAsync().catch(() => null);
    setLocationGranted(loc ? loc.granted : null);
  }, []);

  useEffect(() => {
    void refreshPermissions();
  }, [refreshPermissions]);

  useEffect(() => {
    return registerScreenActions('accessibility-settings', {
      describeScreen: () =>
        `You are on Accessibility Settings. Active language is ${SUPPORTED_LANGUAGES[settings.language].name}, speech rate is ${settings.speechRate}x, theme is ${settings.themeMode}, high contrast is ${settings.highContrast ? 'on' : 'off'}. Say: Set speech rate to 2x, Test speech, Enable dark mode, Enable light mode, Switch language to Kannada or Hindi, or Go back.`,
    });
  }, [registerScreenActions, settings.highContrast, settings.language, settings.speechRate, settings.themeMode]);

  const handleTestVoice = () => {
    const rateLabel = settings.speechRate === 2 ? '2x' : settings.speechRate === 1 ? '1x' : `${settings.speechRate}x`;
    const phrase = `${SUPPORTED_LANGUAGES[settings.language].sampleVoicePhrase} Current speech speed is ${rateLabel}.`;
    announce(phrase, { speak: true, interrupt: true, rate: settings.speechRate });
  };

  const handleReset = () => {
    setShowResetConfirm(true);
  };

  const confirmReset = async () => {
    setShowResetConfirm(false);
    await resetSettings();
    triggerHaptic('success');
    announce('Accessibility settings restored to defaults.');
  };

  const handleReplayOnboarding = async () => {
    await resetOnboarding();
    router.replace('/onboarding');
  };

  return (
    <AccessibleScreen title="Accessibility Settings">
      <View style={styles.headerRow}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => {
            stopSpeaking();
            safeGoBack('/dashboard', '/accessibility-settings');
          }}
          style={styles.backButton}
        />
        <AccessibleText variant="heading" style={styles.headerTitle}>
          Accessibility Settings
        </AccessibleText>
      </View>

      {/* Live Preview Card */}
      <View
        accessible
        accessibilityLabel={`Live typography preview at ${settings.fontScale} times size.`}
        style={[
          styles.previewCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.primary,
            borderWidth: palette.highContrast ? 2 : 1.5,
          },
        ]}
      >
        <AccessibleText variant="caption" tone="accent" bold>
          LIVE DISPLAY PREVIEW ({settings.fontScale}x)
        </AccessibleText>
        <AccessibleText variant="heading" style={styles.previewHeading}>
          Clear, readable text everywhere
        </AccessibleText>
        <AccessibleText variant="body" tone="secondary">
          Changes apply immediately across every VisionMate screen.
        </AccessibleText>
      </View>

      {/* Theme Selection */}
      <AccessibleText variant="label" style={styles.sectionTitle}>
        Appearance Theme
      </AccessibleText>
      <View style={styles.gridRow} accessibilityRole="radiogroup">
        {THEME_OPTIONS.map((option) => {
          const isSelected = settings.themeMode === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                triggerHaptic('light');
                updateSettings({ themeMode: option.value });
                announce(`${option.label} theme selected.`, { speak: false });
              }}
              accessibilityRole="radio"
              accessibilityLabel={`${option.label} theme`}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              style={[
                styles.chipButton,
                {
                  backgroundColor: isSelected
                    ? palette.surfaceElevated
                    : palette.surface,
                  borderColor: isSelected ? palette.primary : palette.border,
                  borderWidth: isSelected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <Ionicons
                name={option.icon}
                size={scaleFont(20)}
                color={isSelected ? palette.primary : palette.textSecondary}
              />
              <AccessibleText variant="caption" bold={isSelected} center>
                {option.label}
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      {/* High Contrast */}
      <AccessibleSwitchRow
        title="High-Contrast Mode"
        description="Maximizes text contrast and strengthens button and card borders."
        icon="contrast-outline"
        value={settings.highContrast}
        onValueChange={(value) => {
          updateSettings({ highContrast: value });
          announce(
            value ? 'High contrast mode enabled.' : 'High contrast mode disabled.',
            { speak: false }
          );
        }}
      />

      {/* Font Size Scale */}
      <AccessibleText variant="label" style={styles.sectionTitle}>
        Text Size Scale
      </AccessibleText>
      <View style={styles.scaleList} accessibilityRole="radiogroup">
        {FONT_SCALE_OPTIONS.map((option) => {
          const isSelected = settings.fontScale === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                triggerHaptic('light');
                updateSettings({ fontScale: option.value });
                announce(`Text size set to ${option.label}.`, { speak: false });
              }}
              accessibilityRole="radio"
              accessibilityLabel={`${option.label}, ${option.description}`}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              style={[
                styles.scaleRow,
                {
                  backgroundColor: isSelected
                    ? palette.surfaceElevated
                    : palette.surface,
                  borderColor: isSelected ? palette.primary : palette.border,
                  borderWidth: isSelected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <View>
                <AccessibleText variant="subheading" bold={isSelected}>
                  {option.label}
                </AccessibleText>
                <AccessibleText variant="caption" tone="secondary">
                  {option.description}
                </AccessibleText>
              </View>
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={scaleFont(24)}
                color={isSelected ? palette.primary : palette.textMuted}
              />
            </Pressable>
          );
        })}
      </View>

      {/* Language Selector */}
      <LanguageSelector
        selectedLanguage={settings.language}
        onSelect={(language) => {
          updateSettings({ language });
          announce(
            `Language changed to ${SUPPORTED_LANGUAGES[language].name}.`
          );
        }}
        title="Voice & UI Language"
      />

      {/* Voice Feedback & Rate */}
      <AccessibleSwitchRow
        title="Spoken Voice Feedback"
        description="Reads key announcements, confirmations, and screen guidance aloud."
        icon="volume-high-outline"
        value={settings.voiceFeedbackEnabled}
        onValueChange={(value) => {
          updateSettings({ voiceFeedbackEnabled: value });
          if (!value) stopSpeaking();
        }}
      />

      <AccessibleText variant="label" style={styles.sectionTitle}>
        Speech Rate
      </AccessibleText>
      <View style={styles.speechRateList} accessibilityRole="radiogroup">
        {SPEECH_RATE_OPTIONS.map((option) => {
          const isSelected = settings.speechRate === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                triggerHaptic('light');
                void updateSettings({ speechRate: option.value });
                announce(`Speech rate changed to ${option.shortLabel}.`, {
                  speak: true,
                  interrupt: true,
                  rate: option.value,
                });
              }}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityHint={`Sets spoken playback speed to ${option.label}`}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              style={[
                styles.scaleRow,
                {
                  backgroundColor: isSelected
                    ? palette.surfaceElevated
                    : palette.surface,
                  borderColor: isSelected ? palette.primary : palette.border,
                  borderWidth: isSelected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <AccessibleText variant="subheading" bold={isSelected}>
                {option.label}
              </AccessibleText>
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={scaleFont(22)}
                color={isSelected ? palette.primary : palette.textMuted}
              />
            </Pressable>
          );
        })}
      </View>

      <AccessibleButton
        label="Test Speech"
        variant="outline"
        icon="play-circle-outline"
        onPress={handleTestVoice}
        accessibilityLabel="Test Speech"
        accessibilityHint={`Speaks a sample phrase at the active ${settings.speechRate}x speed`}
        style={styles.testVoiceBtn}
      />

      {/* Touch & Motion */}
      <AccessibleSwitchRow
        title="Haptic Feedback"
        description="Provides gentle vibration feedback on buttons and toggles."
        icon="phone-portrait-outline"
        value={settings.hapticFeedbackEnabled}
        onValueChange={(value) => updateSettings({ hapticFeedbackEnabled: value })}
      />

      <AccessibleSwitchRow
        title="Reduce Motion"
        description="Simplifies animations for visual comfort and battery savings."
        icon="sparkles-outline"
        value={settings.reduceMotion}
        onValueChange={(value) => updateSettings({ reduceMotion: value })}
      />

      <AccessibleSwitchRow
        title="Voice-First Startup"
        description="Opens straight into the Voice Assistant screen after launch for hands-free earphone use."
        icon="mic-outline"
        value={Boolean(settings.voiceFirstStartup)}
        onValueChange={(value) => {
          updateSettings({ voiceFirstStartup: value });
          announce(
            value
              ? 'Voice-First startup enabled. Future launches will open Voice Assistant.'
              : 'Voice-First startup disabled. Future launches will open Dashboard.'
          );
        }}
      />

      <AccessibleSwitchRow
        title="TalkBack Compatibility Mode"
        description={`Coordinates VisionMate speech with Android TalkBack (${isScreenReaderActive ? 'TalkBack Active' : 'TalkBack Not Detected'}) to prevent overlapping audio.`}
        icon="accessibility-outline"
        value={settings.talkBackCompatibilityEnabled ?? true}
        onValueChange={(value) => {
          updateSettings({ talkBackCompatibilityEnabled: value });
          announce(
            value
              ? 'TalkBack compatibility enabled. Short status messages will defer to TalkBack.'
              : 'TalkBack compatibility disabled.',
            { speak: true, interrupt: true }
          );
        }}
      />

      <AccessibleSwitchRow
        title='Wake Word ("Hey VisionMate")'
        description='In hands-free continuous mode, waits for "Hey VisionMate" before running a command so background voices are ignored.'
        icon="ear-outline"
        value={settings.wakeWordEnabled ?? true}
        onValueChange={(value) => {
          updateSettings({ wakeWordEnabled: value });
          announce(
            value
              ? 'Wake word enabled. Say Hey VisionMate to start voice commands.'
              : 'Wake word disabled. Continuous listening will execute speech directly.'
          );
        }}
      />

      <AccessibleText variant="label" style={styles.sectionTitle}>
        Physical Button Shortcuts
      </AccessibleText>

      <AccessibleSwitchRow
        title="Enable Volume Up to Capture"
        description="Inside AI Vision, press the physical Volume Up button once to capture an image and hear its description."
        icon="volume-high-outline"
        value={settings.volumeUpCaptureEnabled ?? true}
        onValueChange={(value) => {
          updateSettings({ volumeUpCaptureEnabled: value });
          announce(
            value
              ? 'Volume Up to Capture enabled. Inside AI Vision, press Volume Up once to capture an image and hear its description.'
              : 'Volume Up to Capture disabled. Volume Up will adjust system volume normally.'
          );
        }}
      />

      <AccessibleSwitchRow
        title="Enable Double-Press Volume Up to Open VisionMate"
        description="Temporarily unavailable in this diagnostic build (background Accessibility Service disabled). Foreground Volume Up capture and Volume Down repeat remain active."
        icon="phone-portrait-outline"
        value={false}
        onValueChange={() => {
          updateSettings({ doubleVolumeUpOpenEnabled: false });
          announce(
            isDoublePressOpenShortcutSupported() || !isVolumeShortcutNativeAvailable()
              ? 'Double-press Volume Up to open VisionMate from the background is temporarily unavailable in this diagnostic build. Foreground Volume Up capture and Volume Down repeat inside AI Vision remain active.'
              : 'Double-press Volume Up to open VisionMate from the background is temporarily unavailable in this diagnostic build.'
          );
        }}
      />

      <AccessibleSwitchRow
        title="Enable Volume Down to Repeat Description"
        description="Inside AI Vision, press the physical Volume Down button to repeat the previous image description."
        icon="volume-low-outline"
        value={settings.volumeDownRepeatEnabled ?? true}
        onValueChange={(value) => {
          updateSettings({ volumeDownRepeatEnabled: value });
          announce(
            value
              ? 'Volume Down to Repeat Description enabled. Inside AI Vision, press Volume Down to hear the previous image description again.'
              : 'Volume Down to Repeat Description disabled.'
          );
        }}
      />

      <EmergencyContactsSection
        showOpenSosLink
        onOpenSosScreen={() => router.push('/emergency-sos')}
      />

      {/* Permission Status & Privacy Information */}
      <AccessibleText variant="label" style={styles.sectionTitle}>
        Permission Status &amp; Privacy
      </AccessibleText>
      <View
        accessible
        accessibilityLabel={`Permissions: Camera is ${cameraPermission?.granted ? 'granted' : 'not granted'}. Microphone is ${micGranted ? 'granted' : 'not granted'}. Location is ${locationGranted ? 'granted' : 'not granted'}.`}
        style={[
          styles.previewCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: palette.highContrast ? 2 : 1,
          },
        ]}
      >
        <AccessibleText variant="subheading" bold>
          Device Permissions (Requested On Demand)
        </AccessibleText>
        <AccessibleText variant="body" tone="secondary" style={styles.previewHeading}>
          Camera: {cameraPermission?.granted ? 'Granted' : 'Not yet granted'} • Microphone:{' '}
          {micGranted ? 'Granted' : 'Not yet granted'} • Location:{' '}
          {locationGranted ? 'Granted' : 'Not yet granted'}
        </AccessibleText>
        <AccessibleText variant="caption" tone="muted">
          Privacy: API keys and database credentials remain on the backend server. VisionMate asks for permissions only when you use Camera, Voice, or Navigation.
        </AccessibleText>
        <AccessibleButton
          label="Open Device Permission Settings"
          variant="outline"
          icon="settings-outline"
          onPress={() => {
            announce('Opening device settings.');
            void Linking.openSettings();
          }}
          accessibilityHint="Opens Android or system app settings to review Camera, Microphone, and Location permissions."
          style={{ marginTop: SPACING.sm }}
        />
      </View>

      <View style={styles.footerActions}>
        <AccessibleButton
          label="Replay Onboarding Guide"
          variant="secondary"
          icon="refresh-outline"
          onPress={handleReplayOnboarding}
        />
        <AccessibleButton
          label="Reset Accessibility Defaults"
          variant="danger"
          icon="trash-outline"
          onPress={handleReset}
        />
      </View>

      <ConfirmDialog
        visible={showResetConfirm}
        title="Reset Accessibility Settings"
        message="Restore default dark navy theme, standard font size, and voice feedback settings?"
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        onConfirm={confirmReset}
        onCancel={() => setShowResetConfirm(false)}
      />
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  backButton: {
    minHeight: 48,
    paddingHorizontal: SPACING.md,
  },
  headerTitle: {
    flex: 1,
  },
  previewCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  previewHeading: {
    marginVertical: 4,
  },
  sectionTitle: {
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  gridRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  chipButton: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  scaleList: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  speechRateList: {
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  scaleRow: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  testVoiceBtn: {
    marginBottom: SPACING.md,
  },
  footerActions: {
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
});

