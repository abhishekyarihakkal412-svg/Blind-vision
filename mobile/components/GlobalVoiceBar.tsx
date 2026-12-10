import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '../hooks/AccessibilityContext';
import {
  isGlobalVoiceBarVisibleRoute,
  useVoiceCommands,
} from '../hooks/VoiceCommandContext';
import { AccessibleText } from './AccessibleText';

/**
 * Persistent hands-free voice command bar displayed inside SafeAreaView on all
 * authenticated feature screens (excluding pre-auth screens and VoiceAssistantScreen).
 */
export function GlobalVoiceBar() {
  const pathname = usePathname();
  const visible = isGlobalVoiceBarVisibleRoute(pathname);
  const { palette, settings, scaleFont } = useAccessibility();
  const {
    assistantState,
    liveTranscript,
    errorMessage,
    lastSpokenFeedback,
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
    describeCurrentScreen,
  } = useVoiceCommands();

  const [showTextInput, setShowTextInput] = useState(false);
  const [typedText, setTypedText] = useState('');

  if (!visible) {
    return null;
  }

  const isListening = assistantState === 'listening';
  const isSpeaking = assistantState === 'speaking';
  const isProcessing =
    assistantState === 'processing' ||
    assistantState === 'requesting-permission';

  const handleMicPress = () => {
    if (isSpeaking) {
      stopAudio();
      return;
    }
    if (isListening) {
      stopListening();
      return;
    }
    startListening().catch(() => {});
  };

  const handleSubmitTyped = async () => {
    const trimmed = typedText.trim();
    if (!trimmed) return;
    setTypedText('');
    setShowTextInput(false);
    await submitCommandText(trimmed);
  };

  const lang = settings.language;
  const wakeActive = continuousListening && (settings.wakeWordEnabled ?? true);
  const localizedStatus = {
    listening: awaitingWakeCommand
      ? lang === 'kn'
        ? 'ಹೇಳಿ, ಕೇಳುತ್ತಿದ್ದೇನೆ...'
        : lang === 'hi'
          ? 'हाँ, बोलिए... कमांड सुन रहे हैं'
          : 'Awake! Speak your command...'
      : wakeActive
        ? lang === 'kn'
          ? 'ಪ್ರಾರಂಭಿಸಲು "ಹೇ ವಿಷನ್‌ಮೇಟ್" ಎಂದು ಹೇಳಿ...'
          : lang === 'hi'
            ? 'शुरू करने के लिए "हे विज़नमेट" बोलें...'
            : 'Listening for "Hey VisionMate"...'
        : lang === 'kn'
          ? 'ಕೇಳಿಸಲಾಗುತ್ತಿದೆ... ದಯವಿಟ್ಟು ಮಾತನಾಡಿ'
          : lang === 'hi'
            ? 'सुन रहे हैं... कृपया बोलें'
            : 'Listening... Speak a command',
    processing:
      lang === 'kn'
        ? 'ಆಜ್ಞೆಯನ್ನು ಕಾರ್ಯಗತಗೊಳಿಸಲಾಗುತ್ತಿದೆ...'
        : lang === 'hi'
          ? 'कमांड चलाया जा रहा है...'
          : 'Executing voice command...',
    speaking:
      lang === 'kn' ? 'ಮಾತನಾಡುತ್ತಿದೆ...' : lang === 'hi' ? 'बोल रहे हैं...' : 'Speaking...',
    idle:
      lang === 'kn'
        ? 'ಧ್ವನಿ ಆಜ್ಞೆಗಾಗಿ ಮೈಕ್ ಒತ್ತಿರಿ'
        : lang === 'hi'
          ? 'वॉइस कमांड के लिए माइक दबाएं'
          : 'Tap Voice to navigate or control screen',
    voiceLabel:
      lang === 'kn' ? 'ಧ್ವನಿ' : lang === 'hi' ? 'आवाज़' : 'Voice',
    listeningLabel:
      lang === 'kn' ? 'ಕೇಳುತ್ತಿದೆ' : lang === 'hi' ? 'सुन रहा है' : 'Listening',
    stopAudioLabel:
      lang === 'kn' ? 'ನಿಲ್ಲಿಸಿ' : lang === 'hi' ? 'रोकें' : 'Stop Audio',
  };

  const statusText = isListening
    ? liveTranscript || localizedStatus.listening
    : isProcessing
      ? localizedStatus.processing
      : isSpeaking
        ? lastSpokenFeedback || localizedStatus.speaking
        : errorMessage || lastSpokenFeedback || localizedStatus.idle;

  const micColor = isListening
    ? palette.danger
    : isSpeaking
      ? palette.accent
      : isProcessing
        ? palette.warning
        : palette.primary;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          borderTopWidth: palette.highContrast ? 2 : 1,
        },
      ]}
    >
      {/* Confirmation Bar for sensitive voice commands */}
      {pendingConfirmation && (
        <View
          accessibilityLiveRegion="assertive"
          accessibilityRole="alert"
          style={[
            styles.confirmCard,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.warning,
              borderWidth: 1.5,
            },
          ]}
        >
          <AccessibleText variant="caption" bold style={styles.confirmPrompt}>
            {pendingConfirmation.promptMessage}
          </AccessibleText>
          <View style={styles.confirmActions}>
            <Pressable
              onPress={confirmPendingAction}
              accessibilityRole="button"
              accessibilityLabel="Confirm voice action"
              style={[styles.confirmBtn, { backgroundColor: palette.primary }]}
            >
              <Ionicons
                name="checkmark"
                size={scaleFont(16)}
                color={palette.primaryText}
              />
              <AccessibleText
                variant="caption"
                bold
                style={{ color: palette.primaryText }}
              >
                Confirm (Yes)
              </AccessibleText>
            </Pressable>
            <Pressable
              onPress={cancelPendingAction}
              accessibilityRole="button"
              accessibilityLabel="Cancel voice action"
              style={[
                styles.confirmBtn,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  borderWidth: 1,
                },
              ]}
            >
              <Ionicons
                name="close"
                size={scaleFont(16)}
                color={palette.textPrimary}
              />
              <AccessibleText variant="caption" bold>
                Cancel (No)
              </AccessibleText>
            </Pressable>
          </View>
        </View>
      )}

      {/* Optional compact command input bar for devices without STT or noisy rooms */}
      {showTextInput && (
        <View style={styles.inputRow}>
          <TextInput
            value={typedText}
            onChangeText={setTypedText}
            onSubmitEditing={handleSubmitTyped}
            placeholder='Try "Open AI Vision" or "Go back"'
            placeholderTextColor={palette.textMuted}
            returnKeyType="send"
            accessibilityLabel="Type voice command"
            style={[
              styles.textInput,
              {
                color: palette.textPrimary,
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
                fontSize: scaleFont(14),
              },
            ]}
          />
          <Pressable
            onPress={handleSubmitTyped}
            accessibilityRole="button"
            accessibilityLabel="Run voice command"
            style={[styles.sendBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons
              name="send"
              size={scaleFont(18)}
              color={palette.primaryText}
            />
          </Pressable>
        </View>
      )}

      {/* Status + Action Controls Row */}
      <View style={styles.row}>
        <Pressable
          onPress={handleMicPress}
          accessibilityRole="button"
          accessibilityLabel={
            isListening
              ? 'Stop listening for voice command'
              : isSpeaking
                ? 'Stop speaking'
                : 'Speak voice command'
          }
          accessibilityHint="Activates global voice navigation and action control."
          style={[styles.micPill, { backgroundColor: micColor }]}
        >
          <Ionicons
            name={
              isListening
                ? 'radio-button-on'
                : isSpeaking
                  ? 'volume-high'
                  : 'mic'
            }
            size={scaleFont(20)}
            color={palette.primaryText}
          />
          <AccessibleText
            variant="caption"
            bold
            style={{ color: palette.primaryText }}
          >
            {isListening
              ? localizedStatus.listeningLabel
              : isSpeaking
                ? localizedStatus.stopAudioLabel
                : localizedStatus.voiceLabel}
          </AccessibleText>
        </Pressable>

        <View style={styles.statusCol} accessibilityLiveRegion="polite">
          <AccessibleText
            variant="caption"
            numberOfLines={2}
            tone={assistantState === 'error' ? 'danger' : 'secondary'}
          >
            {statusText}
          </AccessibleText>
        </View>

        <Pressable
          onPress={describeCurrentScreen}
          accessibilityRole="button"
          accessibilityLabel={
            lang === 'kn'
              ? 'ಈ ಪರದೆಯಲ್ಲಿ ನಾನು ಏನು ಮಾಡಬಹುದು'
              : lang === 'hi'
                ? 'इस स्क्रीन पर मैं क्या कर सकता हूँ'
                : 'What can I do here'
          }
          accessibilityHint="Speaks available voice commands for the current screen."
          style={[
            styles.iconBtn,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
              borderWidth: 1,
            },
          ]}
        >
          <Ionicons
            name="help-circle-outline"
            size={scaleFont(20)}
            color={palette.textPrimary}
          />
        </Pressable>

        <Pressable
          onPress={() => setShowTextInput((prev) => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showTextInput }}
          accessibilityLabel={
            lang === 'kn'
              ? 'ಟೈಪ್ ಮಾಡಿದ ಧ್ವನಿ ಆಜ್ಞೆ ತೋರಿಸಿ ಅಥವಾ ಮರೆಮಾಡಿ'
              : lang === 'hi'
                ? 'टाइप करने वाला कमांड बॉक्स दिखाएं या छिपाएं'
                : 'Toggle typed voice command'
          }
          style={[
            styles.iconBtn,
            {
              backgroundColor: showTextInput
                ? palette.primary
                : palette.surfaceElevated,
              borderColor: palette.border,
              borderWidth: 1,
            },
          ]}
        >
          <Ionicons
            name="keypad-outline"
            size={scaleFont(18)}
            color={showTextInput ? palette.primaryText : palette.textPrimary}
          />
        </Pressable>

        <Pressable
          onPress={toggleContinuousListening}
          accessibilityRole="switch"
          accessibilityState={{ checked: continuousListening }}
          accessibilityLabel="Continuous hands-free listening"
          accessibilityHint="Keeps listening for subsequent voice commands until turned off."
          style={[
            styles.loopBtn,
            {
              backgroundColor: continuousListening
                ? palette.accent
                : palette.surfaceElevated,
              borderColor: continuousListening
                ? palette.accent
                : palette.border,
              borderWidth: 1,
            },
          ]}
        >
          <Ionicons
            name="infinite"
            size={scaleFont(18)}
            color={
              continuousListening ? palette.primaryText : palette.textSecondary
            }
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
  },
  confirmCard: {
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    gap: SPACING.xs,
  },
  confirmPrompt: {
    lineHeight: 19,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  confirmBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  textInput: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
  },
  sendBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  micPill: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  statusCol: {
    flex: 1,
    paddingHorizontal: SPACING.xs,
    justifyContent: 'center',
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loopBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
