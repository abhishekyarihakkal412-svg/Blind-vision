import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility, useAuth, useVoiceCommands } from '@/hooks';
import {
  AccessibleButton,
  AccessibleInput,
  AccessibleScreen,
  AccessibleText,
  SafetyNoticeBanner,
} from '@/components';

/**
 * Accessible Login Screen.
 * Phase 1 uses local device session storage; Phase 6 connects POST /api/auth/login.
 */
export function LoginScreen() {
  const { palette, announce, triggerHaptic, scaleFont } = useAccessibility();
  const { login, continueAsGuest } = useAuth();
  const { registerScreenActions } = useVoiceCommands();

  const passwordRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleGuestMode = async () => {
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      await continueAsGuest();
      triggerHaptic('success');
      announce('Continuing in Guest Demo mode. Opening dashboard.');
      router.replace('/dashboard');
    } finally {
      setIsSubmitting(false);
    }
  };

  const guestRef = useRef(handleGuestMode);
  guestRef.current = handleGuestMode;

  useEffect(() => {
    announce(
      'Sign In screen. Enter your email and password, tap Continue in Guest Demo Mode, or use the Voice button to say Guest demo mode.'
    );
  }, [announce]);

  useEffect(() => {
    return registerScreenActions('login', {
      describeScreen: () =>
        'You are on the Sign In screen. Enter email and password, or use Voice commands to say Guest demo mode, Open settings, or Switch language.',
      loginGuestDemo: async () => {
        await guestRef.current();
        return {
          success: true,
          alreadySpoken: true,
          spokenMessage: 'Signed in with Guest Demo mode.',
        };
      },
    });
  }, [registerScreenActions]);

  const handleLogin = async () => {
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const session = await login({ email, password });
      triggerHaptic('success');
      announce(`Signed in as ${session.user.fullName}. Opening dashboard.`);
      router.replace('/dashboard');
    } catch (err) {
      triggerHaptic('error');
      const message =
        err instanceof Error ? err.message : 'Unable to sign in right now.';
      setErrorMessage(message);
      announce(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleScreen title="Sign In" keyboardAware>
      <View style={styles.headerRow}>
        <View style={styles.brandRow}>
          <View
            style={[
              styles.logoBadge,
              { backgroundColor: palette.primary },
            ]}
          >
            <Ionicons
              name="eye"
              size={scaleFont(24)}
              color={palette.primaryText}
            />
          </View>
          <AccessibleText variant="heading">VisionMate</AccessibleText>
        </View>

        <AccessibleButton
          label="Accessibility"
          variant="outline"
          icon="accessibility-outline"
          fullWidth={false}
          onPress={() => router.push('/accessibility-settings')}
          accessibilityHint="Adjust font size, high contrast, theme, and voice speed before signing in."
          style={styles.a11yShortcut}
        />
      </View>

      <View style={styles.titleBlock}>
        <AccessibleText variant="title" accessibilityRole="header">Sign In</AccessibleText>
        <AccessibleText variant="body" tone="secondary" style={styles.subtitle}>
          Access your personalized accessibility settings and VisionMate
          assistant.
        </AccessibleText>
      </View>

      {errorMessage ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={[
            styles.errorBanner,
            {
              backgroundColor: palette.dangerBackground,
              borderColor: palette.danger,
            },
          ]}
        >
          <Ionicons
            name="alert-circle"
            size={scaleFont(20)}
            color={palette.danger}
            style={styles.errorIcon}
          />
          <AccessibleText variant="body" tone="danger" style={styles.flexText}>
            {errorMessage}
          </AccessibleText>
        </View>
      ) : null}

      <View
        style={[
          styles.formCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: palette.highContrast ? 2 : 1,
          },
        ]}
      >
        <AccessibleInput
          label="Email Address"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          leftIcon="mail-outline"
          required
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <AccessibleInput
          label="Password"
          inputRef={passwordRef}
          value={password}
          onChangeText={setPassword}
          placeholder="Enter your password"
          isPassword
          autoCapitalize="none"
          autoComplete="password"
          leftIcon="lock-closed-outline"
          required
          returnKeyType="done"
          onSubmitEditing={handleLogin}
        />

        <AccessibleButton
          label="Sign In"
          variant="primary"
          icon="log-in-outline"
          loading={isSubmitting}
          onPress={handleLogin}
          style={styles.primaryAction}
        />
      </View>

      <SafetyNoticeBanner
        title="Sign In or Explore as Guest"
        message="Sign in with your account or tap Guest Demo Mode—or say Guest demo mode using the Voice button below—to open the dashboard right away."
      />

      <View style={styles.secondaryActions}>
        <AccessibleButton
          label="Continue in Guest Demo Mode"
          variant="secondary"
          icon="person-outline"
          disabled={isSubmitting}
          onPress={handleGuestMode}
          accessibilityHint="Opens the main dashboard immediately with a local guest profile."
        />

        <AccessibleButton
          label="Create a New Account"
          variant="outline"
          icon="person-add-outline"
          disabled={isSubmitting}
          onPress={() => router.push('/register')}
        />
      </View>
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  logoBadge: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  a11yShortcut: {
    minHeight: 48,
    paddingHorizontal: SPACING.md,
  },
  titleBlock: {
    marginBottom: SPACING.lg,
  },
  subtitle: {
    marginTop: SPACING.xs,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorIcon: {
    marginRight: SPACING.sm,
  },
  flexText: {
    flex: 1,
  },
  formCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md + 2,
    marginBottom: SPACING.md,
  },
  primaryAction: {
    marginTop: SPACING.xs,
  },
  secondaryActions: {
    gap: SPACING.sm,
  },
});

