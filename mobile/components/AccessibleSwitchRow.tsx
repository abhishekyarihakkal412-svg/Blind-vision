import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { AccessibleText } from './AccessibleText';

interface AccessibleSwitchRowProps {
  title: string;
  description: string;
  value: boolean;
  onValueChange: (nextValue: boolean) => void;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityHint?: string;
}

/**
 * Full-row accessible toggle control. Tapping anywhere on the row toggles the switch,
 * improving usability for TalkBack and low-vision users.
 */
export function AccessibleSwitchRow({
  title,
  description,
  value,
  onValueChange,
  icon,
  accessibilityHint,
}: AccessibleSwitchRowProps) {
  const { palette, scaleFont, triggerHaptic } = useAccessibility();

  const handleToggle = () => {
    triggerHaptic('light');
    onValueChange(!value);
  };

  return (
    <Pressable
      onPress={handleToggle}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint ?? description}
      accessibilityState={{ checked: value }}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? palette.surfacePressed : palette.surface,
          borderColor: palette.border,
          borderWidth: palette.highContrast ? 2 : 1,
        },
      ]}
    >
      {icon && (
        <View
          style={[
            styles.iconBadge,
            { backgroundColor: palette.surfaceElevated },
          ]}
        >
          <Ionicons
            name={icon}
            size={scaleFont(22)}
            color={palette.secondary}
          />
        </View>
      )}

      <View style={styles.textGroup}>
        <AccessibleText variant="subheading">{title}</AccessibleText>
        <AccessibleText variant="caption" tone="secondary" style={styles.desc}>
          {description}
        </AccessibleText>
      </View>

      <Switch
        value={value}
        onValueChange={handleToggle}
        importantForAccessibility="no-hide-descendants"
        trackColor={{
          false: palette.surfaceElevated,
          true: palette.primary,
        }}
        thumbColor={palette.primaryText}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH_TARGET + 12,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  textGroup: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  desc: {
    marginTop: 2,
  },
});

