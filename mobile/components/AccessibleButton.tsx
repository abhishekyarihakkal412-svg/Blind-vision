import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { AccessibleText } from './AccessibleText';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';

interface AccessibleButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Large touch-friendly button (>= 56dp) with TalkBack state semantics,
 * haptic feedback, and high-contrast border support.
 */
export function AccessibleButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  iconPosition = 'left',
  loading = false,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  fullWidth = true,
  style,
}: AccessibleButtonProps) {
  const { palette, scaleFont, triggerHaptic } = useAccessibility();
  const isDisabled = disabled || loading;

  const getColors = (pressed: boolean) => {
    switch (variant) {
      case 'primary':
        return {
          backgroundColor: pressed ? palette.primaryPressed : palette.primary,
          borderColor: palette.highContrast ? palette.border : palette.primary,
          textColor: palette.primaryText,
        };
      case 'secondary':
        return {
          backgroundColor: pressed
            ? palette.surfacePressed
            : palette.surfaceElevated,
          borderColor: palette.border,
          textColor: palette.textPrimary,
        };
      case 'outline':
        return {
          backgroundColor: pressed ? palette.surfacePressed : 'transparent',
          borderColor: palette.highContrast ? palette.border : palette.secondary,
          textColor: palette.highContrast ? palette.textPrimary : palette.secondary,
        };
      case 'danger':
        return {
          backgroundColor: pressed
            ? palette.surfacePressed
            : palette.dangerBackground,
          borderColor: palette.danger,
          textColor: palette.danger,
        };
      case 'ghost':
        return {
          backgroundColor: pressed ? palette.surfacePressed : 'transparent',
          borderColor: 'transparent',
          textColor: palette.secondary,
        };
    }
  };

  const handlePress = () => {
    if (isDisabled) return;
    triggerHaptic('light');
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => {
        const colors = getColors(pressed);
        return [
          styles.button,
          fullWidth && styles.fullWidth,
          {
            backgroundColor: colors.backgroundColor,
            borderColor: colors.borderColor,
            borderWidth: variant === 'ghost' ? 0 : palette.highContrast ? 2 : 1.5,
            opacity: isDisabled ? 0.55 : 1,
          },
          style,
        ];
      }}
    >
      {({ pressed }) => {
        const colors = getColors(pressed);
        const iconSize = scaleFont(22);

        return (
          <View style={styles.content}>
            {loading ? (
              <ActivityIndicator
                size="small"
                color={colors.textColor}
                style={styles.spinner}
              />
            ) : (
              icon &&
              iconPosition === 'left' && (
                <Ionicons
                  name={icon}
                  size={iconSize}
                  color={colors.textColor}
                  style={styles.iconLeft}
                />
              )
            )}
            <AccessibleText
              variant="label"
              bold
              style={[
                styles.label,
                {
                  color: colors.textColor,
                  fontSize: scaleFont(16),
                },
              ]}
            >
              {label}
            </AccessibleText>
            {!loading && icon && iconPosition === 'right' && (
              <Ionicons
                name={icon}
                size={iconSize}
                color={colors.textColor}
                style={styles.iconRight}
              />
            )}
          </View>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    textAlign: 'center',
  },
  iconLeft: {
    marginRight: SPACING.sm,
  },
  iconRight: {
    marginLeft: SPACING.sm,
  },
  spinner: {
    marginRight: SPACING.sm,
  },
});

