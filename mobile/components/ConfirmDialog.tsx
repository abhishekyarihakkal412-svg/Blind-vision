import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { AccessibleButton } from './AccessibleButton';
import { AccessibleText } from './AccessibleText';

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Cross-platform accessible confirmation modal (works consistently on Android and Web,
 * where React Native's Alert.alert is unsupported).
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { palette, settings, scaleFont } = useAccessibility();

  return (
    <Modal
      visible={visible}
      transparent
      animationType={settings.reduceMotion ? 'none' : 'fade'}
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: destructive ? palette.danger : palette.border,
              borderWidth: palette.highContrast ? 2 : 1.5,
            },
          ]}
        >
          <View style={styles.header}>
            <Ionicons
              name={destructive ? 'warning-outline' : 'help-circle-outline'}
              size={scaleFont(28)}
              color={destructive ? palette.danger : palette.secondary}
              style={styles.icon}
            />
            <AccessibleText variant="heading" style={styles.title}>
              {title}
            </AccessibleText>
          </View>

          <AccessibleText variant="body" tone="secondary" style={styles.message}>
            {message}
          </AccessibleText>

          <View style={styles.actions}>
            <AccessibleButton
              label={cancelLabel}
              variant="secondary"
              onPress={onCancel}
            />
            <AccessibleButton
              label={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 18, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  icon: {
    marginRight: SPACING.sm,
  },
  title: {
    flex: 1,
  },
  message: {
    marginBottom: SPACING.lg,
  },
  actions: {
    gap: SPACING.sm,
  },
});

