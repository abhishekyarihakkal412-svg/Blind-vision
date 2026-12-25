import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility, useEmergency, useVoiceCommands } from '@/hooks';
import { safeGoBack } from '@/services';
import {
  AccessibleButton,
  AccessibleScreen,
  AccessibleText,
  ConfirmDialog,
  EmergencyContactsSection,
  SafetyNoticeBanner,
} from '@/components';

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Accessible Emergency SOS & Live Location Sharing screen.
 * Supports explicit confirmation, deliberate SOS control, active live-sharing
 * banner with countdown & stop control, safe self-test, and trusted family setup.
 */
export function EmergencySOSScreen() {
  const { palette, announce, triggerHaptic } = useAccessibility();
  const { registerScreenActions } = useVoiceCommands();
  const {
    contacts,
    preferences,
    activeSession,
    remainingSeconds,
    sosCountdownSeconds,
    isCountdownActive,
    isStartingSos,
    errorMessage,
    cancelEmergencyCountdown,
    triggerEmergencySos,
    stopEmergencySharing,
    runTestAlert,
  } = useEmergency();

  const [showSosConfirm, setShowSosConfirm] = useState(false);

  const emergencyRef = useRef({
    contacts,
    preferences,
    activeSession,
    remainingSeconds,
    triggerEmergencySos,
    stopEmergencySharing,
    runTestAlert,
  });
  emergencyRef.current = {
    contacts,
    preferences,
    activeSession,
    remainingSeconds,
    triggerEmergencySos,
    stopEmergencySharing,
    runTestAlert,
  };

  useEffect(() => {
    return registerScreenActions('emergency-sos', {
      describeScreen: () => {
        const s = emergencyRef.current;
        if (s.activeSession?.isActive) {
          return `Emergency SOS is currently active with ${Math.ceil(s.remainingSeconds / 60)} minutes remaining. Say Stop sharing to turn off live location sharing, or Go back.`;
        }
        return `You are on Emergency SOS. You have ${s.contacts.length} trusted emergency contact${s.contacts.length === 1 ? '' : 's'} configured. Say VisionMate emergency, Send my location to my family, or Go back.`;
      },
      triggerEmergencySos: async () => {
        const res = await emergencyRef.current.triggerEmergencySos();
        return {
          success: res.ok,
          spokenMessage: res.spokenMessage,
          alreadySpoken: true,
          errorCode: res.ok ? undefined : 'action_failed',
        };
      },
      stopEmergencySharing: async () => {
        if (!emergencyRef.current.activeSession?.isActive) {
          const msg = 'Live location sharing is not currently active.';
          announce(msg, { speak: true, interrupt: true });
          return { success: false, spokenMessage: msg, alreadySpoken: true };
        }
        const msg = await emergencyRef.current.stopEmergencySharing('manual');
        return { success: true, spokenMessage: msg, alreadySpoken: true };
      },
      testEmergencyAlert: async () => {
        const res = await emergencyRef.current.runTestAlert();
        return {
          success: res.ready,
          spokenMessage: res.summary,
          alreadySpoken: true,
        };
      },
    });
  }, [announce, registerScreenActions]);

  const handleSosPress = () => {
    triggerHaptic('medium');
    if (preferences.allowDirectSosButton) {
      void triggerEmergencySos();
      return;
    }
    setShowSosConfirm(true);
    announce(
      'Confirm sending emergency alert and live location to your trusted contacts.',
      { speak: true, interrupt: true }
    );
  };

  return (
    <AccessibleScreen title="Emergency SOS">
      <View style={styles.headerRow}>
        <AccessibleButton
          label="Back"
          variant="outline"
          icon="arrow-back-outline"
          fullWidth={false}
          onPress={() => safeGoBack('/dashboard', '/emergency-sos')}
          accessibilityLabel="Go back"
        />
        <AccessibleText variant="heading" style={styles.headerTitle}>
          Emergency SOS & Live Location
        </AccessibleText>
      </View>

      {isCountdownActive ? (
        <View
          accessible
          accessibilityLiveRegion="assertive"
          accessibilityLabel={`Emergency SOS countdown active. Sending alert in ${sosCountdownSeconds} seconds. Tap Cancel Emergency or say Cancel Emergency to stop.`}
          style={[
            styles.activeCard,
            {
              backgroundColor: palette.dangerBackground,
              borderColor: palette.danger,
            },
          ]}
        >
          <AccessibleText variant="heading" tone="danger">
            SENDING EMERGENCY SOS IN {sosCountdownSeconds}s
          </AccessibleText>
          <AccessibleText variant="body">
            Say Cancel Emergency or tap the button below to stop accidental activation.
          </AccessibleText>
          <AccessibleButton
            label="CANCEL EMERGENCY"
            variant="outline"
            icon="close-circle-outline"
            onPress={() => cancelEmergencyCountdown()}
            accessibilityLabel="Cancel Emergency SOS countdown"
          />
        </View>
      ) : null}

      {activeSession?.isActive ? (
        <View
          accessible
          accessibilityLiveRegion="assertive"
          accessibilityLabel={`Live location sharing active. Remaining time ${formatCountdown(remainingSeconds)}.`}
          style={[
            styles.activeCard,
            {
              backgroundColor: palette.dangerBackground,
              borderColor: palette.danger,
            },
          ]}
        >
          <AccessibleText variant="heading" tone="danger">
            LIVE LOCATION SHARING ACTIVE
          </AccessibleText>
          <AccessibleText variant="body">
            Sharing with {activeSession.notifiedContacts.map((c) => c.name).join(', ')} • Time left:{' '}
            {formatCountdown(remainingSeconds)}
          </AccessibleText>
          <AccessibleText variant="caption" tone="secondary">
            {activeSession.latitude != null && activeSession.longitude != null
              ? `Latest coordinates: ${activeSession.latitude.toFixed(5)}, ${activeSession.longitude.toFixed(5)}`
              : 'GPS coordinates unavailable for this alert.'}
          </AccessibleText>

          {activeSession.mapUrl ? (
            <AccessibleButton
              label="Open Shared Map Link"
              variant="outline"
              icon="map-outline"
              onPress={() => {
                Linking.openURL(activeSession.mapUrl).catch(() => {});
              }}
              accessibilityLabel="Open your current shared map link"
            />
          ) : null}

          <AccessibleButton
            label="STOP LIVE LOCATION SHARING"
            variant="danger"
            icon="stop-circle-outline"
            onPress={() => void stopEmergencySharing('manual')}
            accessibilityLabel="Stop live location sharing immediately"
          />
        </View>
      ) : (
        <View
          style={[
            styles.sosCard,
            {
              backgroundColor: palette.surface,
              borderColor: palette.danger,
              borderWidth: 2,
            },
          ]}
        >
          <AccessibleText variant="heading">Send Emergency Alert</AccessibleText>
          <AccessibleText variant="body" tone="secondary">
            Obtains your current GPS location, notifies your trusted family contacts, and shares live updates only for {preferences.shareDurationMinutes} minutes.
          </AccessibleText>
          <AccessibleButton
            label={isStartingSos ? 'Starting Emergency SOS...' : 'ACTIVATE EMERGENCY SOS'}
            variant="danger"
            icon="alert-circle-outline"
            loading={isStartingSos}
            onPress={handleSosPress}
            accessibilityLabel="Activate Emergency SOS"
            accessibilityHint={
              preferences.allowDirectSosButton
                ? 'Starts emergency alert immediately with your configured settings'
                : 'Opens confirmation before notifying trusted family contacts'
            }
          />
        </View>
      )}

      {errorMessage ? (
        <View
          accessible
          accessibilityLiveRegion="assertive"
          style={[
            styles.errorBox,
            {
              backgroundColor: palette.dangerBackground,
              borderColor: palette.danger,
            },
          ]}
        >
          <AccessibleText variant="body" tone="danger">
            {errorMessage}
          </AccessibleText>
        </View>
      ) : null}

      <SafetyNoticeBanner
        tone="info"
        title="Emergency Privacy & Consent"
        message="VisionMate never tracks you continuously without permission, never exposes your location publicly, and shares updates only with your selected trusted contacts for the configured time window."
      />

      <EmergencyContactsSection />

      <ConfirmDialog
        visible={showSosConfirm}
        title="Confirm Emergency SOS"
        message={`Notify ${contacts.length} trusted contact(s) (${contacts.map((c) => c.name).join(', ') || 'none configured'}) and start ${preferences.shareDurationMinutes}-minute live GPS location sharing?`}
        confirmLabel="Send SOS Alert"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => {
          setShowSosConfirm(false);
          void triggerEmergencySos();
        }}
        onCancel={() => {
          setShowSosConfirm(false);
          announce('Emergency SOS cancelled.', { speak: true, interrupt: true });
        }}
      />
    </AccessibleScreen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  headerTitle: {
    flex: 1,
  },
  sosCard: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  activeCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 2,
    padding: SPACING.md,
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  errorBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
});
