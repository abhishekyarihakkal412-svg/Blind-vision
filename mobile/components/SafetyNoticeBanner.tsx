import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { AccessibleText } from './AccessibleText';

interface SafetyNoticeBannerProps {
  title: string;
  message: string;
  tone?: 'info' | 'warning';
}

/**
 * Prominent accessible notice banner for privacy disclosures and safety limitations.
 */
export function SafetyNoticeBanner({
  title,
  message,
  tone = 'info',
}: SafetyNoticeBannerProps) {
  const { palette, scaleFont } = useAccessibility();
  const iconColor = tone === 'warning' ? palette.warning : palette.secondary;

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${title}. ${message}`}
      style={[
        styles.banner,
        {
          backgroundColor: palette.surface,
          borderColor: tone === 'warning' ? palette.warning : palette.border,
          borderWidth: palette.highContrast ? 2 : 1.25,
        },
      ]}
    >
      <Ionicons
        name={
          tone === 'warning'
            ? 'shield-checkmark-outline'
            : 'information-circle-outline'
        }
        size={scaleFont(22)}
        color={iconColor}
        style={styles.icon}
      />
      <View style={styles.content}>
        <AccessibleText variant="label" bold style={styles.title}>
          {title}
        </AccessibleText>
        <AccessibleText variant="caption" tone="secondary" style={styles.messageText}>
          {message}
        </AccessibleText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
    width: '100%',
  },
  icon: {
    marginRight: SPACING.sm,
    marginTop: 2,
    flexShrink: 0,
  },
  content: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    marginBottom: 4,
  },
  messageText: {
    flexShrink: 1,
  },
});

