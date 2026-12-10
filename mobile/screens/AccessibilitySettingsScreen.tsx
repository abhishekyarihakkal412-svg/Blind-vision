import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
  AccessibleButton,
  AccessibleScreen,
  AccessibleSwitchRow,
  AccessibleText,
  ConfirmDialog,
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

  useEffect(() => {
    return registerScreenActions('accessibility-settings', {
      describeScreen: () =>
        `You are on Accessibility Settings. Active language is ${SUPPORTED_LANGUAGES[settings.language].name}, theme is ${settings.themeMode}, high contrast is ${settings.highContrast ? 'on' : 'off'}. Say: Enable dark mode, Enable light mode, Switch language to Kannada or Hindi, Increase speech volume, or Go back.`,
    });
  }, [registerScreenActions, settings.highContrast, settings.language, settings.themeMode]);

  const handleTestVoice = () => {
    const phrase = SUPPORTED_LANGUAGES[settings.language].sampleVoicePhrase;
    announce(phrase, { speak: true, interrupt: true });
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
            router.back();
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
      <View style={styles.gridRow} accessibilityRole="radiogroup">
        {SPEECH_RATE_OPTIONS.map((option) => {
          const isSelected = settings.speechRate === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                triggerHaptic('light');
                updateSettings({ speechRate: option.value });
              }}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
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
              <AccessibleText variant="caption" bold={isSelected} center>
                {option.label}
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      <AccessibleButton
        label="Test Voice Output"
        variant="outline"
        icon="play-circle-outline"
        onPress={handleTestVoice}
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

