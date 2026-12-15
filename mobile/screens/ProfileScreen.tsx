import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { RADIUS, SPACING, SUPPORTED_LANGUAGES } from '@/constants';
import { useAccessibility, useAuth, useVoiceCommands } from '@/hooks';
import { clearAllConversations, clearAllWorkTasks, safeGoBack } from '@/services';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleText,
  ConfirmDialog,
  SafetyNoticeBanner,
} from '@/components';

/**
 * User Profile & Privacy Data Control Screen.
 * Shows active profile summary, language/accessibility shortcuts, local data deletion,
 * and sign-out confirmation.
 */
export function ProfileScreen() {
  const { palette, settings, announce, stopSpeaking, scaleFont, triggerHaptic } =
    useAccessibility();
  const { session, logout } = useAuth();
  const { registerScreenActions } = useVoiceCommands();

  const [showClearDataConfirm, setShowClearDataConfirm] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  useEffect(() => {
    return registerScreenActions('profile', {
      describeScreen: () =>
        `You are on Profile for ${session?.user.fullName ?? 'Guest User'}. Say: Open settings, Open conversation history, Sign out, or Go to home.`,
    });
  }, [registerScreenActions, session?.user.fullName]);

  const user = session?.user;
  const languageInfo = SUPPORTED_LANGUAGES[settings.language];

  const handleReadProfileSummary = () => {
    const name = user?.fullName ?? 'Guest User';
    const accountType = user?.isGuest ? 'Guest Demo account' : 'Local account';
    const summary = `Profile for ${name}. Email: ${user?.email ?? 'Not set'}. Account type: ${accountType}. Active language: ${languageInfo.name}. Text scale: ${settings.fontScale}x. High contrast mode is ${settings.highContrast ? 'enabled' : 'disabled'}.`;
    announce(summary, { speak: true });
  };

  const handleClearLocalData = async () => {
    setShowClearDataConfirm(false);
    await Promise.all([
      clearAllConversations(session?.accessToken),
      clearAllWorkTasks(),
    ]);
    triggerHaptic('success');
    announce('Saved conversation history and work tasks deleted from this device.');
  };

  const handleSignOut = async () => {
    setShowSignOutConfirm(false);
    stopSpeaking();
    await logout();
    router.replace('/login');
  };

  return (
    <AccessibleScreen title="User Profile">
      <View style={styles.topBar}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back"
          fullWidth={false}
          onPress={() => {
            stopSpeaking();
            safeGoBack('/dashboard', '/profile');
          }}
          style={styles.compactBtn}
        />
        <AccessibleText variant="heading" style={styles.screenTitle}>
          User Profile
        </AccessibleText>
        <View style={styles.placeholderSpace} />
      </View>

      {/* Profile Summary Card */}
      <View
        style={[
          styles.profileCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.primary,
            borderWidth: palette.highContrast ? 2 : 1.5,
          },
        ]}
      >
        <View
          style={[
            styles.avatarCircle,
            { backgroundColor: palette.surfaceElevated },
          ]}
        >
          <Ionicons
            name="person-outline"
            size={scaleFont(40)}
            color={palette.secondary}
          />
        </View>

        <AccessibleText variant="title" center>
          {user?.fullName ?? 'Guest User'}
        </AccessibleText>
        <AccessibleText variant="body" tone="secondary" center>
          {user?.email ?? 'guest@visionmate.local'}
        </AccessibleText>

        <View
          style={[
            styles.badge,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
            },
          ]}
        >
          <AccessibleText variant="caption" tone="accent" bold>
            {user?.isGuest ? 'Guest Demo Session' : 'Registered Local Profile'}
          </AccessibleText>
        </View>

        <AccessibleButton
          label="Read Profile Summary Aloud"
          variant="outline"
          icon="volume-high-outline"
          onPress={handleReadProfileSummary}
          style={styles.readSummaryBtn}
        />
      </View>

      {/* Active Accessibility Summary */}
      <View
        style={[
          styles.infoCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: palette.highContrast ? 2 : 1.25,
          },
        ]}
      >
        <AccessibleText variant="heading" style={styles.cardTitle}>
          Active Preferences
        </AccessibleText>
        <AccessibleText variant="body" tone="secondary">
          • Language: {languageInfo.name} ({languageInfo.nativeName})
        </AccessibleText>
        <AccessibleText variant="body" tone="secondary">
          • Theme: {settings.themeMode.toUpperCase()}
          {settings.highContrast ? ' (High Contrast)' : ''}
        </AccessibleText>
        <AccessibleText variant="body" tone="secondary">
          • Text Size: {settings.fontScale}x
        </AccessibleText>
        <AccessibleText variant="body" tone="secondary">
          • Voice Feedback: {settings.voiceFeedbackEnabled ? 'On' : 'Off'} (
          {settings.speechRate}x)
        </AccessibleText>
      </View>

      <SafetyNoticeBanner
        title="Data & Privacy Controls"
        message="You have full control over your local VisionMate data. Cloud synchronization and account deletion endpoints connect in Phase 6."
        tone="info"
      />

      <View style={styles.actions}>
        <AccessibleButton
          label="Accessibility Settings"
          variant="secondary"
          icon="accessibility-outline"
          onPress={() => router.push('/accessibility-settings')}
        />
        <AccessibleButton
          label="Conversation History"
          variant="secondary"
          icon="chatbubbles-outline"
          onPress={() => router.push('/conversation-history')}
        />
        <AccessibleButton
          label="Delete Saved History & Tasks"
          variant="danger"
          icon="trash-outline"
          onPress={() => setShowClearDataConfirm(true)}
        />
        <AccessibleButton
          label="Sign Out"
          variant="outline"
          icon="log-out-outline"
          onPress={() => setShowSignOutConfirm(true)}
        />
      </View>

      <ConfirmDialog
        visible={showClearDataConfirm}
        title="Delete Saved History & Tasks"
        message="This permanently removes all saved conversation history and work tasks from this device. Your accessibility settings will stay intact."
        confirmLabel="Delete Data"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleClearLocalData}
        onCancel={() => setShowClearDataConfirm(false)}
      />

      <ConfirmDialog
        visible={showSignOutConfirm}
        title="Sign Out"
        message="Do you want to sign out of VisionMate on this device?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleSignOut}
        onCancel={() => setShowSignOutConfirm(false)}
      />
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
  compactBtn: {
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
  profileCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    marginBottom: SPACING.md,
    gap: SPACING.xs,
  },
  avatarCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  badge: {
    marginTop: SPACING.xs,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  readSummaryBtn: {
    marginTop: SPACING.md,
  },
  infoCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md + 2,
    marginBottom: SPACING.md,
    gap: 4,
  },
  cardTitle: {
    marginBottom: SPACING.xs,
  },
  actions: {
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
});

