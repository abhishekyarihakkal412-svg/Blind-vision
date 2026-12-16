import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  DASHBOARD_FEATURES,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
  SUPPORTED_LANGUAGES,
} from '@/constants';
import { useAccessibility, useAuth, useEmergency, useVoiceCommands } from '@/hooks';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleText,
  ConfirmDialog,
  FeatureCard,
  SafetyNoticeBanner,
} from '@/components';
import { DashboardFeature } from '@/types';

/**
 * VisionMate Main Dashboard.
 * Displays the 5 primary feature cards, quick Accessibility Settings access,
 * and the prominent Microphone Button launching the Phase 2 Voice Assistant.
 */
export function DashboardScreen() {
  const { palette, settings, announce, stopSpeaking, scaleFont } =
    useAccessibility();
  const { session, logout } = useAuth();
  const { activeSession, remainingSeconds, stopEmergencySharing } =
    useEmergency();
  const { registerScreenActions } = useVoiceCommands();

  const [selectedFeature, setSelectedFeature] =
    useState<DashboardFeature | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  useEffect(() => {
    announce(
      'VisionMate Home screen. Select a tool below, tap Repeat Screen Info, or use the voice button at the bottom.'
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return registerScreenActions('dashboard', {
      describeScreen: () =>
        settings.language === 'kn'
          ? 'ನೀವು ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿದ್ದೀರಿ. AI Vision ತೆರೆಯಿರಿ, ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಿರಿ, ರೆಸ್ಯೂಮ್ ಮಾಡಿ, ಇಮೇಲ್ ಬರೆಯಿರಿ, ಅಥವಾ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ ಎಂದು ಹೇಳಿ.'
          : settings.language === 'hi'
            ? 'आप डैशबोर्ड पर हैं। कहें: AI Vision खोलो, डॉक्यूमेंट असिस्टेंट खोलो, रिज़्यूमे बनाओ, ईमेल ड्राफ्ट करो, या सेटिंग्स खोलो।'
            : 'You are on the VisionMate Dashboard. Say: Open AI Vision, Open document assistant, Read my PDF, Create my resume, Draft an email, Show my tasks, Call Abhishek, VisionMate emergency, Open voice assistant, or Open settings.',
    });
  }, [registerScreenActions, settings.language]);

  const handleFeaturePress = (feature: DashboardFeature) => {
    if (feature.id === 'voice-assistant') {
      router.push('/voice-assistant');
      return;
    }
    if (feature.id === 'ai-vision') {
      router.push('/vision');
      return;
    }
    if (feature.id === 'document-reader') {
      router.push('/document-reader');
      return;
    }
    if (feature.id === 'work-assistant') {
      router.push('/work-assistant');
      return;
    }
    if (feature.id === 'smart-navigation') {
      router.push('/navigation');
      return;
    }
    if (feature.id === 'conversation-history') {
      router.push('/conversation-history');
      return;
    }
    if (feature.id === 'emergency-sos') {
      router.push('/emergency-sos');
      return;
    }
    if (feature.id === 'smart-memory') {
      router.push('/smart-memory');
      return;
    }
    setSelectedFeature(feature);
    announce(`${feature.title}. ${feature.phaseSummary}`);
  };

  const handleSignOut = () => {
    setShowSignOutConfirm(true);
  };

  const confirmSignOut = async () => {
    setShowSignOutConfirm(false);
    stopSpeaking();
    await logout();
    router.replace('/login');
  };

  const langInfo = SUPPORTED_LANGUAGES[settings.language];
  const displayName = session?.user.fullName ?? 'Friend';

  return (
    <AccessibleScreen title="Dashboard">
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.greetingBlock}>
          <AccessibleText variant="caption" tone="accent" bold>
            {langInfo.greeting} • {langInfo.nativeName}
          </AccessibleText>
          <AccessibleText variant="title">Hello, {displayName}</AccessibleText>
          {session?.user.isGuest && (
            <AccessibleText variant="caption" tone="muted">
              Guest Demo Session (Phase 1)
            </AccessibleText>
          )}
        </View>

        <View style={styles.topActions}>
          <Pressable
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel="User Profile"
            accessibilityHint="Opens your profile, preferences summary, and data deletion controls."
            style={({ pressed }) => [
              styles.iconAction,
              {
                backgroundColor: pressed
                  ? palette.surfacePressed
                  : palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1,
              },
            ]}
          >
            <Ionicons
              name="person-outline"
              size={scaleFont(24)}
              color={palette.textPrimary}
            />
          </Pressable>

          <Pressable
            onPress={() => router.push('/accessibility-settings')}
            accessibilityRole="button"
            accessibilityLabel="Accessibility Settings"
            accessibilityHint="Opens theme, font size, high contrast, and voice feedback settings."
            style={({ pressed }) => [
              styles.iconAction,
              {
                backgroundColor: pressed
                  ? palette.surfacePressed
                  : palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1,
              },
            ]}
          >
            <Ionicons
              name="accessibility-outline"
              size={scaleFont(24)}
              color={palette.secondary}
            />
          </Pressable>

          <Pressable
            onPress={handleSignOut}
            accessibilityRole="button"
            accessibilityLabel="Sign Out"
            accessibilityHint="Signs out and returns to the login screen."
            style={({ pressed }) => [
              styles.iconAction,
              {
                backgroundColor: pressed
                  ? palette.surfacePressed
                  : palette.surface,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1,
              },
            ]}
          >
            <Ionicons
              name="log-out-outline"
              size={scaleFont(24)}
              color={palette.textSecondary}
            />
          </Pressable>
        </View>
      </View>

      {/* Live SOS Sharing Active Banner */}
      {activeSession?.isActive ? (
        <View
          accessible
          accessibilityLiveRegion="assertive"
          style={[
            styles.sosLiveBanner,
            {
              backgroundColor: palette.dangerBackground,
              borderColor: palette.danger,
            },
          ]}
        >
          <AccessibleText variant="subheading" tone="danger" bold>
            SOS LIVE LOCATION SHARING ACTIVE ({Math.ceil(remainingSeconds / 60)}m left)
          </AccessibleText>
          <AccessibleButton
            label="STOP LIVE LOCATION SHARING"
            variant="danger"
            icon="stop-circle-outline"
            onPress={() => void stopEmergencySharing('manual')}
            accessibilityLabel="Stop live location sharing immediately"
          />
        </View>
      ) : null}

      {/* Quick Accessibility Banner */}
      <AccessibleButton
        label="Accessibility & Voice Settings"
        variant="secondary"
        icon="options-outline"
        onPress={() => router.push('/accessibility-settings')}
        accessibilityHint="Customize font size, high contrast, speech rate, and language."
        style={styles.settingsButton}
      />

      <AccessibleButton
        label="Repeat Screen Info"
        variant="outline"
        icon="volume-high-outline"
        onPress={() =>
          announce(
            'You are on the VisionMate Home screen. Available tools: Voice Assistant, AI Vision, Document Reader, Smart Navigation, Smart Memory, Work Assistant, Emergency SOS, and Conversation History. Say Return to home from any screen to come back here.',
            { speak: true, interrupt: true, force: true }
          )
        }
        accessibilityHint="Speaks an overview of all tools available on the Home screen."
        style={styles.settingsButton}
      />

      {/* Five Required Feature Cards */}
      <View style={styles.sectionHeader}>
        <AccessibleText variant="heading">Assistant Tools</AccessibleText>
        <AccessibleText variant="caption" tone="secondary">
          Select a tool or use the microphone below
        </AccessibleText>
      </View>

      {DASHBOARD_FEATURES.map((feature) => (
        <FeatureCard
          key={feature.id}
          feature={feature}
          onPress={handleFeaturePress}
        />
      ))}

      <SafetyNoticeBanner
        title="Mobility Safety Notice"
        message="VisionMate assists with digital information, reading, and visual descriptions. It does not provide reliable obstacle detection and must not replace a white cane or mobility training."
        tone="warning"
      />

      {/* Accessible Feature Phase Overview Modal */}
      <Modal
        visible={selectedFeature !== null}
        transparent
        animationType={settings.reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => setSelectedFeature(null)}
      >
        <View style={styles.modalOverlay}>
          <View
            accessibilityViewIsModal
            style={[
              styles.modalCard,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
                borderWidth: palette.highContrast ? 2 : 1.5,
              },
            ]}
          >
            {selectedFeature && (
              <>
                <View style={styles.modalHeader}>
                  <View
                    style={[
                      styles.modalIconBox,
                      { backgroundColor: palette.surface },
                    ]}
                  >
                    <Ionicons
                      name={selectedFeature.icon}
                      size={scaleFont(30)}
                      color={palette.secondary}
                    />
                  </View>
                  <View style={styles.modalTitleGroup}>
                    <AccessibleText variant="caption" tone="accent" bold>
                      Scheduled for {selectedFeature.targetPhase}
                    </AccessibleText>
                    <AccessibleText variant="heading">
                      {selectedFeature.title}
                    </AccessibleText>
                  </View>
                </View>

                <AccessibleText
                  variant="body"
                  tone="secondary"
                  style={styles.modalBody}
                >
                  {selectedFeature.phaseSummary}
                </AccessibleText>

                <View style={styles.modalActions}>
                  <AccessibleButton
                    label="Read Aloud"
                    variant="outline"
                    icon="volume-high-outline"
                    onPress={() =>
                      announce(
                        `${selectedFeature.title}. ${selectedFeature.phaseSummary}`,
                        { speak: true }
                      )
                    }
                  />
                  <AccessibleButton
                    label="Close"
                    variant="primary"
                    onPress={() => {
                      stopSpeaking();
                      setSelectedFeature(null);
                    }}
                  />
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      <ConfirmDialog
        visible={showSignOutConfirm}
        title="Sign Out"
        message="Do you want to sign out of VisionMate on this device?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        destructive
        onConfirm={confirmSignOut}
        onCancel={() => setShowSignOutConfirm(false)}
      />
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  greetingBlock: {
    flex: 1,
  },
  topActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  iconAction: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsButton: {
    marginBottom: SPACING.lg,
  },
  sosLiveBanner: {
    borderRadius: RADIUS.lg,
    borderWidth: 2,
    padding: SPACING.md,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  sectionHeader: {
    marginBottom: SPACING.md,
    gap: 2,
  },
  micDock: {
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 18, 0.78)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  modalIconBox: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  modalTitleGroup: {
    flex: 1,
  },
  modalBody: {
    marginBottom: SPACING.lg,
  },
  modalActions: {
    gap: SPACING.sm,
  },
});

