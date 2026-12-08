import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { MicState } from '@/types';
import { AccessibleText } from './AccessibleText';

interface MicButtonProps {
  state: MicState;
  onPress: () => void;
  helperLabel?: string;
}

const STATE_CONFIG: Record<
  MicState,
  {
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    accessibilityLabel: string;
    accessibilityHint: string;
  }
> = {
  idle: {
    title: 'Tap to Speak',
    icon: 'mic',
    accessibilityLabel: 'Voice Assistant Microphone. Ready.',
    accessibilityHint:
      'Double tap to speak a voice command or ask a question.',
  },
  listening: {
    title: 'Listening...',
    icon: 'radio',
    accessibilityLabel: 'Microphone is listening.',
    accessibilityHint: 'Double tap to stop listening.',
  },
  processing: {
    title: 'Processing...',
    icon: 'hourglass-outline',
    accessibilityLabel: 'Processing voice command.',
    accessibilityHint: 'Please wait while VisionMate prepares a response.',
  },
  speaking: {
    title: 'Speaking...',
    icon: 'volume-high',
    accessibilityLabel: 'VisionMate is speaking.',
    accessibilityHint: 'Double tap to stop spoken output.',
  },
};

/**
 * Prominent accessible microphone button with distinct idle, listening,
 * and processing states, animated pulse feedback, and TalkBack announcements.
 */
export function MicButton({ state, onPress, helperLabel }: MicButtonProps) {
  const { palette, settings, scaleFont, triggerHaptic } = useAccessibility();
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (settings.reduceMotion || state === 'idle') {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);
      return;
    }

    const useNativeDriver = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.18,
          duration: state === 'listening' ? 650 : 900,
          useNativeDriver,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: state === 'listening' ? 650 : 900,
          useNativeDriver,
        }),
      ])
    );

    loop.start();
    return () => loop.stop();
  }, [pulseAnim, settings.reduceMotion, state]);

  const config = STATE_CONFIG[state];
  const gradientColors =
    state === 'listening'
      ? palette.micListening
      : state === 'processing' || state === 'speaking'
        ? palette.micProcessing
        : palette.micIdle;

  const handlePress = () => {
    triggerHaptic('medium');
    onPress();
  };

  return (
    <View style={styles.container}>
      <View style={styles.buttonArea}>
        {state !== 'idle' && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pulseRing,
              {
                borderColor: gradientColors[0],
                transform: [{ scale: pulseAnim }],
              },
            ]}
          />
        )}

        <Pressable
          onPress={handlePress}
          accessibilityRole="button"
          accessibilityLabel={config.accessibilityLabel}
          accessibilityHint={config.accessibilityHint}
          accessibilityState={{
            busy: state === 'processing',
            selected: state === 'listening',
          }}
          style={({ pressed }) => [
            styles.pressable,
            {
              borderColor: palette.highContrast ? palette.border : '#FFFFFF44',
              borderWidth: palette.highContrast ? 3 : 2,
              transform: [{ scale: pressed ? 0.95 : 1 }],
            },
          ]}
        >
          <LinearGradient
            colors={gradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.gradientCircle}
          >
            <Ionicons
              name={config.icon}
              size={scaleFont(34)}
              color={palette.primaryText}
            />
          </LinearGradient>
        </Pressable>
      </View>

      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.statusPill,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
          },
        ]}
      >
        <View
          style={[
            styles.statusDot,
            {
              backgroundColor:
                state === 'listening'
                  ? palette.success
                  : state === 'processing'
                    ? palette.warning
                    : state === 'speaking'
                      ? palette.accent
                      : palette.secondary,
            },
          ]}
        />
        <AccessibleText variant="label" bold>
          {config.title}
        </AccessibleText>
      </View>

      {helperLabel ? (
        <AccessibleText variant="caption" tone="muted" center style={styles.helper}>
          {helperLabel}
        </AccessibleText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  buttonArea: {
    width: 108,
    height: 108,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 3,
    opacity: 0.75,
  },
  pressable: {
    width: 84,
    height: 84,
    borderRadius: 42,
    overflow: 'hidden',
    elevation: 8,
  },
  gradientCircle: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusPill: {
    marginTop: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  helper: {
    marginTop: 6,
    maxWidth: 300,
  },
});

