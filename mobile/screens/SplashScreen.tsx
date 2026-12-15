import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility, useAuth } from '@/hooks';
import { AccessibleButton, AccessibleScreen, AccessibleText } from '@/components';

/**
 * Branded VisionMate Splash Screen.
 * Hydrates persisted accessibility preferences and auth state, then routes to
 * Onboarding (first run), Dashboard (active session), or Login.
 */
export function SplashScreen() {
  const { palette, settings, isLoaded, announce } = useAccessibility();
  const { isHydrated, hasCompletedOnboarding, session } = useAuth();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;
  const navigatedRef = useRef(false);

  const navigateNext = () => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;

    if (!hasCompletedOnboarding) {
      router.replace('/onboarding');
    } else if (session) {
      router.replace(settings.voiceFirstStartup ? '/voice-assistant' : '/dashboard');
    } else {
      router.replace('/login');
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'web') {
      ExpoSplashScreen.hideAsync().catch(() => {});
    }

    if (settings.reduceMotion) {
      fadeAnim.setValue(1);
      scaleAnim.setValue(1);
    } else {
      const useNativeDriver = Platform.OS !== 'web';
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 500,
          useNativeDriver,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 7,
          useNativeDriver,
        }),
      ]).start();
    }
  }, [fadeAnim, scaleAnim, settings.reduceMotion]);

  useEffect(() => {
    if (!isLoaded || !isHydrated) return;

    const welcomeAnnouncement = !hasCompletedOnboarding
      ? 'Welcome to VisionMate. I am your accessibility assistant. Starting voice-guided setup.'
      : session
        ? 'VisionMate is ready. Opening your assistant.'
        : 'VisionMate is ready. Opening sign in.';
    announce(welcomeAnnouncement, {
      speak: settings.voiceFeedbackEnabled,
    });
    const timer = setTimeout(() => {
      navigateNext();
    }, 2600);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, isHydrated]);

  return (
    <AccessibleScreen title="Welcome" scroll={false} contentStyle={styles.container}>
      <Animated.View
        style={[
          styles.heroBlock,
          {
            opacity: fadeAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <LinearGradient
          colors={palette.micIdle}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.emblem,
            {
              borderColor: palette.highContrast ? palette.border : '#FFFFFF44',
              borderWidth: palette.highContrast ? 3 : 1.5,
            },
          ]}
        >
          <Ionicons name="eye" size={56} color={palette.primaryText} />
        </LinearGradient>

        <AccessibleText variant="hero" center style={styles.brandTitle}>
          VisionMate
        </AccessibleText>

        <AccessibleText variant="subheading" tone="accent" center>
          AI-Powered Digital Independence Assistant
        </AccessibleText>

        <AccessibleText
          variant="body"
          tone="secondary"
          center
          style={styles.tagline}
        >
          Voice-first accessibility, clear visual descriptions, and private
          document assistance designed for Android.
        </AccessibleText>
      </Animated.View>

      <View style={styles.footer}>
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.statusBox,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        >
          <AccessibleText variant="caption" tone="secondary" center>
            {isLoaded && isHydrated
              ? 'Loading your accessibility profile...'
              : 'Initializing VisionMate...'}
          </AccessibleText>
        </View>

        <AccessibleButton
          label="Continue Now"
          variant="outline"
          icon="arrow-forward"
          iconPosition="right"
          onPress={navigateNext}
          accessibilityHint="Skips the splash delay and opens the next screen."
        />
      </View>
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'space-between',
    paddingVertical: SPACING.xl,
  },
  heroBlock: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
  },
  emblem: {
    width: 112,
    height: 112,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.lg,
    elevation: 8,
  },
  brandTitle: {
    marginBottom: SPACING.xs,
  },
  tagline: {
    marginTop: SPACING.md,
    maxWidth: 330,
  },
  footer: {
    gap: SPACING.md,
  },
  statusBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
});

