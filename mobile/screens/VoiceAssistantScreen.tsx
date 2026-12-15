import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  LANGUAGE_LIST,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
  SUPPORTED_LANGUAGES,
} from '@/constants';
import { useAccessibility, useVoiceAssistant } from '@/hooks';
import { getSuggestedVoiceCommands, safeGoBack } from '@/services';
import {
  AccessibleButton,
  AccessibleInput,
  AccessibleScreen,
  AccessibleText,
  MicButton,
  SafetyNoticeBanner,
} from '@/components';
import { MicState, VoiceAssistantState } from '@/types';

function mapAssistantToMicState(state: VoiceAssistantState): MicState {
  switch (state) {
    case 'listening':
      return 'listening';
    case 'requesting-permission':
    case 'processing':
      return 'processing';
    case 'speaking':
      return 'speaking';
    default:
      return 'idle';
  }
}

function getStatusHeadline(state: VoiceAssistantState): string {
  switch (state) {
    case 'requesting-permission':
      return 'Checking microphone permission...';
    case 'listening':
      return 'Listening... Speak clearly now.';
    case 'processing':
      return 'Understanding your command...';
    case 'speaking':
      return 'Reading response aloud...';
    case 'error':
      return 'Microphone or speech issue';
    default:
      return 'Ready for your voice command';
  }
}

/**
 * Phase 2 Voice Assistant Screen.
 * Supports on-demand microphone permissions, live speech-to-text capture
 * (Android dev builds & supported web browsers), multilingual command processing
 * (English, Kannada, Hindi), spoken responses via expo-speech, and accessible error recovery.
 */
export function VoiceAssistantScreen() {
  const { palette, settings, updateSettings, announce, scaleFont, triggerHaptic } =
    useAccessibility();
  const {
    engineMode,
    permissionStatus,
    assistantState,
    liveTranscript,
    errorMessage,
    turns,
    continuousListening,
    awaitingWakeCommand,
    toggleContinuousListening,
    pendingConfirmation,
    confirmPendingAction,
    cancelPendingAction,
    startListening,
    stopListening,
    stopAudio,
    submitCommandText,
    openDeviceSettings,
    clearTurns,
    speakResponse,
  } = useVoiceAssistant();

  const [typedCommand, setTypedCommand] = useState('');

  const suggestedCommands = getSuggestedVoiceCommands(settings.language);
  const micState = mapAssistantToMicState(assistantState);

  const handleMicPress = () => {
    if (assistantState === 'speaking') {
      stopAudio();
      return;
    }
    if (assistantState === 'listening') {
      stopListening();
      return;
    }
    startListening();
  };

  const handleSendTyped = async () => {
    const trimmed = typedCommand.trim();
    if (!trimmed) return;
    setTypedCommand('');
    await submitCommandText(trimmed);
  };

  return (
    <AccessibleScreen
      title="Voice Assistant"
      keyboardAware
      showGlobalVoice={false}
      footer={
        <View
          style={[
            styles.micDock,
            {
              backgroundColor: palette.surface,
              borderTopColor: palette.border,
              borderTopWidth: palette.highContrast ? 2 : 1,
            },
          ]}
        >
          {pendingConfirmation && (
            <View
              accessibilityLiveRegion="assertive"
              accessibilityRole="alert"
              style={{
                width: '100%',
                marginBottom: SPACING.sm,
                padding: SPACING.sm,
                borderRadius: RADIUS.md,
                gap: SPACING.xs,
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.warning,
                borderWidth: 1.5,
              }}
            >
              <AccessibleText variant="body" bold>
                {pendingConfirmation.promptMessage}
              </AccessibleText>
              <View style={styles.topBar}>
                <AccessibleButton
                  label="Confirm (Yes)"
                  icon="checkmark"
                  fullWidth={false}
                  onPress={confirmPendingAction}
                  style={styles.compactButton}
                />
                <AccessibleButton
                  label="Cancel (No)"
                  variant="outline"
                  icon="close"
                  fullWidth={false}
                  onPress={cancelPendingAction}
                  style={styles.compactButton}
                />
              </View>
            </View>
          )}
          <MicButton
            state={micState}
            onPress={handleMicPress}
            helperLabel={
              awaitingWakeCommand
                ? 'Awake! Speak your command now...'
                : assistantState === 'listening'
                  ? continuousListening && (settings.wakeWordEnabled ?? true)
                    ? 'Listening for wake word "Hey VisionMate"...'
                    : 'Tap microphone to finish speaking'
                  : assistantState === 'speaking'
                    ? 'Tap microphone to stop speaking'
                    : continuousListening
                      ? `Hands-Free ON${(settings.wakeWordEnabled ?? true) ? ' • Say "Hey VisionMate"' : ''} • ${SUPPORTED_LANGUAGES[settings.language].name}`
                      : `Active voice language: ${SUPPORTED_LANGUAGES[settings.language].name}`
            }
          />
          <AccessibleButton
            label={
              continuousListening
                ? 'Continuous Listening: ON (Tap to Disable)'
                : 'Enable Continuous Listening'
            }
            variant={continuousListening ? 'primary' : 'outline'}
            icon="infinite"
            onPress={toggleContinuousListening}
            accessibilityHint="Only stays active while VisionMate is open and pauses automatically while speaking."
            style={{ marginTop: SPACING.sm }}
          />
        </View>
      }
    >
      {/* Top Bar */}
      <View style={styles.topBar}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => {
            stopAudio();
            safeGoBack('/dashboard', '/voice-assistant');
          }}
          style={styles.compactButton}
        />

        <AccessibleText variant="heading" style={styles.screenTitle}>
          Voice Assistant
        </AccessibleText>

        {turns.length > 0 ? (
          <AccessibleButton
            label="Clear"
            variant="ghost"
            icon="trash-outline"
            fullWidth={false}
            onPress={clearTurns}
            accessibilityHint="Clears the current voice conversation from screen memory."
            style={styles.compactButton}
          />
        ) : (
          <View style={styles.placeholderSpace} />
        )}
      </View>

      {/* Quick Language Selector */}
      <AccessibleText variant="label" style={styles.sectionLabel}>
        Voice Language
      </AccessibleText>
      <View style={styles.langRow} accessibilityRole="radiogroup">
        {LANGUAGE_LIST.map((lang) => {
          const isSelected = settings.language === lang.code;
          return (
            <Pressable
              key={lang.code}
              onPress={() => {
                triggerHaptic('light');
                updateSettings({ language: lang.code });
                announce(`Voice language set to ${lang.name}.`, {
                  speak: settings.voiceFeedbackEnabled,
                });
              }}
              accessibilityRole="radio"
              accessibilityLabel={`${lang.name} (${lang.nativeName})`}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              style={[
                styles.langChip,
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
                {lang.nativeName}
              </AccessibleText>
            </Pressable>
          );
        })}
      </View>

      {/* Runtime / Privacy Notice */}
      {engineMode === 'unavailable-expo-go' ? (
        <SafetyNoticeBanner
          title="Expo Go Runtime Notice"
          message="Live Android speech-to-text requires a development build (npx expo run:android). You can still test microphone permission, quick voice commands, typed commands, and spoken responses right here."
          tone="warning"
        />
      ) : engineMode === 'unavailable-browser' ? (
        <SafetyNoticeBanner
          title="Browser Speech Recognition Notice"
          message="This browser does not expose the Web Speech Recognition API (supported in Chrome and Edge). Use the quick commands or text box below to interact with spoken TTS responses."
          tone="warning"
        />
      ) : (
        <SafetyNoticeBanner
          title="Microphone Privacy"
          message="Microphone access is requested only when you tap Speak, and VisionMate does not save raw audio recordings."
          tone="info"
        />
      )}

      {/* Live Status & Transcript Card */}
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.statusCard,
          {
            backgroundColor: palette.surface,
            borderColor:
              assistantState === 'listening'
                ? palette.success
                : assistantState === 'error'
                  ? palette.danger
                  : palette.border,
            borderWidth: palette.highContrast ? 2 : 1.5,
          },
        ]}
      >
        <View style={styles.statusHeader}>
          <Ionicons
            name={
              assistantState === 'listening'
                ? 'radio-outline'
                : assistantState === 'speaking'
                  ? 'volume-high-outline'
                  : assistantState === 'error'
                    ? 'alert-circle-outline'
                    : 'mic-outline'
            }
            size={scaleFont(22)}
            color={
              assistantState === 'error'
                ? palette.danger
                : assistantState === 'listening'
                  ? palette.success
                  : palette.secondary
            }
          />
          <AccessibleText variant="subheading" style={styles.statusHeadline}>
            {getStatusHeadline(assistantState)}
          </AccessibleText>
        </View>

        {liveTranscript ? (
          <View
            style={[
              styles.transcriptBox,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
          >
            <AccessibleText variant="caption" tone="accent" bold>
              HEARD SO FAR
            </AccessibleText>
            <AccessibleText variant="body" style={styles.transcriptText}>
              {liveTranscript}
            </AccessibleText>
          </View>
        ) : null}

        {assistantState === 'speaking' ? (
          <AccessibleButton
            label="Stop Reading Aloud"
            variant="outline"
            icon="stop-circle-outline"
            onPress={stopAudio}
            style={styles.stopAudioBtn}
          />
        ) : null}
      </View>

      {/* Accessible Microphone Permission / Speech Error Panel */}
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={[
            styles.errorPanel,
            {
              backgroundColor: palette.dangerBackground,
              borderColor: palette.danger,
            },
          ]}
        >
          <View style={styles.errorHeader}>
            <Ionicons
              name="warning-outline"
              size={scaleFont(22)}
              color={palette.danger}
              style={styles.errorIcon}
            />
            <AccessibleText variant="label" tone="danger" bold>
              Voice Input Notice
            </AccessibleText>
          </View>
          <AccessibleText variant="body" tone="danger" style={styles.errorBody}>
            {errorMessage}
          </AccessibleText>

          <View style={styles.errorActions}>
            <AccessibleButton
              label="Retry Microphone"
              variant="secondary"
              icon="refresh-outline"
              onPress={startListening}
            />
            {permissionStatus === 'blocked' && Platform.OS !== 'web' ? (
              <AccessibleButton
                label="Open Android Settings"
                variant="outline"
                icon="settings-outline"
                onPress={openDeviceSettings}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Conversation Turns */}
      <AccessibleText variant="label" style={styles.sectionLabel}>
        Conversation
      </AccessibleText>

      {turns.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        >
          <AccessibleText variant="body" tone="secondary">
            Tap the microphone button below and try saying “What time is it?”,
            “Open accessibility settings”, “Enable high contrast”, or “Switch
            language to Kannada”.
          </AccessibleText>
        </View>
      ) : (
        <View style={styles.turnsList}>
          {turns.map((turn) => {
            const isUser = turn.role === 'user';
            return (
              <View
                key={turn.id}
                accessible
                accessibilityLabel={`${isUser ? 'You said' : 'VisionMate replied'}: ${turn.text}`}
                style={[
                  styles.turnCard,
                  {
                    backgroundColor: isUser
                      ? palette.surfaceElevated
                      : palette.surface,
                    borderColor: isUser ? palette.border : palette.primary,
                    borderWidth: palette.highContrast ? 2 : 1.25,
                  },
                ]}
              >
                <AccessibleText
                  variant="caption"
                  tone={isUser ? 'muted' : 'accent'}
                  bold
                >
                  {isUser ? 'YOU' : 'VISIONMATE'}
                </AccessibleText>
                <AccessibleText variant="body" style={styles.turnText}>
                  {turn.text}
                </AccessibleText>

                {!isUser ? (
                  <AccessibleButton
                    label="Read Again"
                    variant="ghost"
                    icon="volume-high-outline"
                    fullWidth={false}
                    onPress={() => speakResponse(turn.text, turn.language)}
                    style={styles.replayBtn}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {/* Quick Voice Command Chips */}
      <AccessibleText variant="label" style={styles.sectionLabel}>
        Quick Commands
      </AccessibleText>
      <View style={styles.chipsWrap}>
        {suggestedCommands.map((cmd) => (
          <Pressable
            key={cmd.label}
            onPress={() => {
              triggerHaptic('light');
              submitCommandText(cmd.phrase);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Run command: ${cmd.label}`}
            style={({ pressed }) => [
              styles.quickChip,
              {
                backgroundColor: pressed
                  ? palette.surfacePressed
                  : palette.surfaceElevated,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1,
              },
            ]}
          >
            <AccessibleText variant="caption" bold>
              {cmd.label}
            </AccessibleText>
          </Pressable>
        ))}
      </View>

      {/* Accessible Text Fallback Input */}
      <View
        style={[
          styles.typedBox,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: palette.highContrast ? 2 : 1,
          },
        ]}
      >
        <AccessibleInput
          label="Type a Command (Optional)"
          value={typedCommand}
          onChangeText={setTypedCommand}
          placeholder="e.g. What time is it? or Open settings"
          leftIcon="chatbox-ellipses-outline"
          returnKeyType="send"
          onSubmitEditing={handleSendTyped}
        />
        <AccessibleButton
          label="Run Command"
          variant="secondary"
          icon="send-outline"
          disabled={!typedCommand.trim()}
          onPress={handleSendTyped}
        />
      </View>
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  compactButton: {
    minHeight: 48,
    paddingHorizontal: SPACING.md,
  },
  screenTitle: {
    flex: 1,
    textAlign: 'center',
  },
  placeholderSpace: {
    width: 72,
  },
  sectionLabel: {
    marginBottom: SPACING.xs,
    marginTop: SPACING.xs,
  },
  langRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  langChip: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - 6,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
  },
  statusCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  statusHeadline: {
    flex: 1,
  },
  transcriptBox: {
    marginTop: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.sm + 2,
  },
  transcriptText: {
    marginTop: 4,
  },
  stopAudioBtn: {
    marginTop: SPACING.sm,
  },
  errorPanel: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  errorIcon: {
    marginRight: 8,
  },
  errorBody: {
    marginBottom: SPACING.sm,
  },
  errorActions: {
    gap: SPACING.sm,
  },
  emptyCard: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  turnsList: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  turnCard: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  turnText: {
    marginTop: 4,
  },
  replayBtn: {
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 0,
    marginTop: 4,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  quickChip: {
    minHeight: 44,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    justifyContent: 'center',
  },
  typedBox: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  micDock: {
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
});

