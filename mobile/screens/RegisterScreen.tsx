import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility, useAuth, useVoiceCommands } from '@/hooks';
import { safeGoBack } from '@/services';
import {
  AccessibleButton,
  AccessibleInput,
  AccessibleScreen,
  AccessibleText,
  LanguageSelector,
  SafetyNoticeBanner,
} from '@/components';

/**
 * Accessible Registration Screen with inline validation, language selection,
 * and privacy disclosures.
 */
export function RegisterScreen() {
  const { palette, settings, announce, triggerHaptic, scaleFont } =
    useAccessibility();
  const { register, continueAsGuest } = useAuth();
  const { registerScreenActions } = useVoiceCommands();

  const emailRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const confirmRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState(settings.language);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    announce(
      'Create Account screen. Fill in your full name, email, password, and preferred language, or use Guest demo mode.'
    );
  }, [announce]);

  useEffect(() => {
    return registerScreenActions('register', {
      describeScreen: () =>
        'You are on Create Account. Fill your name, email, and password, or use Voice commands to say Guest demo mode, Open settings, or Go back.',
      loginGuestDemo: async () => {
        await continueAsGuest();
        announce('Continuing in Guest Demo mode. Opening dashboard.');
        router.replace('/dashboard');
        return {
          success: true,
          alreadySpoken: true,
          spokenMessage: 'Signed in with Guest Demo mode.',
        };
      },
    });
  }, [announce, continueAsGuest, registerScreenActions]);

  const handleRegister = async () => {
    setErrorMessage('');

    if (password !== confirmPassword) {
      const mismatch = 'Passwords do not match. Please re-enter carefully.';
      setErrorMessage(mismatch);
      triggerHaptic('error');
      announce(mismatch);
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await register({
        fullName,
        email,
        password,
        preferredLanguage,
      });
      triggerHaptic('success');
      announce(
        `Account created for ${session.user.fullName}. Opening VisionMate dashboard.`
      );
      router.replace('/dashboard');
    } catch (err) {
      triggerHaptic('error');
      const message =
        err instanceof Error ? err.message : 'Unable to create account.';
      setErrorMessage(message);
      announce(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleScreen title="Create Account" keyboardAware>
      <View style={styles.topRow}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => safeGoBack('/login', '/register')}
          style={styles.backButton}
        />

        <AccessibleButton
          label="Accessibility"
          variant="ghost"
          icon="accessibility-outline"
          fullWidth={false}
          onPress={() => router.push('/accessibility-settings')}
          style={styles.backButton}
        />
      </View>

      <View style={styles.headerBlock}>
        <AccessibleText variant="title" accessibilityRole="header">Create Account</AccessibleText>
        <AccessibleText variant="body" tone="secondary" style={styles.subtitle}>
          Set up your VisionMate profile and choose your preferred voice
          language.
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
          label="Full Name"
          value={fullName}
          onChangeText={setFullName}
          placeholder="Enter your name"
          autoComplete="name"
          leftIcon="person-outline"
          required
          returnKeyType="next"
          onSubmitEditing={() => emailRef.current?.focus()}
        />

        <AccessibleInput
          label="Email Address"
          inputRef={emailRef}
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
          placeholder="Minimum 8 characters"
          helperText="Use at least 8 characters."
          isPassword
          autoCapitalize="none"
          leftIcon="lock-closed-outline"
          required
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
        />

        <AccessibleInput
          label="Confirm Password"
          inputRef={confirmRef}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Re-enter your password"
          isPassword
          autoCapitalize="none"
          leftIcon="checkmark-circle-outline"
          required
          returnKeyType="done"
          onSubmitEditing={handleRegister}
        />

        <LanguageSelector
          selectedLanguage={preferredLanguage}
          onSelect={setPreferredLanguage}
          title="Preferred Voice Language"
        />

        <AccessibleButton
          label="Create Account"
          variant="primary"
          icon="person-add-outline"
          loading={isSubmitting}
          onPress={handleRegister}
        />
      </View>

      <SafetyNoticeBanner
        title="Privacy & Data Control"
        message="VisionMate never stores API keys in the mobile app and requests camera or microphone access only when you activate those tools."
      />

      <AccessibleButton
        label="Already Have an Account? Sign In"
        variant="ghost"
        onPress={() => router.replace('/login')}
      />
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  backButton: {
    minHeight: 48,
    paddingHorizontal: SPACING.md,
  },
  headerBlock: {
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
});

