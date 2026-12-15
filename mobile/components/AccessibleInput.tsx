import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { AccessibleText } from './AccessibleText';

export type AccessibleTextInputRef = React.ComponentRef<typeof TextInput>;

interface AccessibleInputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  helperText?: string;
  isPassword?: boolean;
  required?: boolean;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  inputRef?: React.RefObject<AccessibleTextInputRef | null>;
}

/**
 * Screen-reader-friendly form input with persistent label, high-contrast focus ring,
 * password visibility toggle, and live-region error announcement.
 */
export function AccessibleInput({
  label,
  value,
  onChangeText,
  error,
  helperText,
  isPassword = false,
  required = false,
  leftIcon,
  inputRef,
  accessibilityLabel,
  accessibilityHint,
  ...rest
}: AccessibleInputProps) {
  const { palette, scaleFont, triggerHaptic } = useAccessibility();
  const [isFocused, setIsFocused] = useState(false);
  const [hidePassword, setHidePassword] = useState(isPassword);

  const borderColor = error
    ? palette.danger
    : isFocused
      ? palette.borderFocused
      : palette.border;

  return (
    <View style={styles.wrapper}>
      <AccessibleText variant="label" tone="primary" style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </AccessibleText>

      <View
        style={[
          styles.inputContainer,
          {
            backgroundColor: palette.surface,
            borderColor,
            borderWidth: isFocused || palette.highContrast || error ? 2 : 1.5,
          },
        ]}
      >
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={scaleFont(20)}
            color={isFocused ? palette.borderFocused : palette.textMuted}
            style={styles.leftIcon}
          />
        )}

        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={isPassword ? hidePassword : false}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholderTextColor={palette.textMuted}
          selectionColor={palette.secondary}
          accessibilityLabel={
            accessibilityLabel ?? (required ? `${label}, required` : label)
          }
          accessibilityHint={accessibilityHint ?? helperText}
          accessibilityState={{ disabled: rest.editable === false }}
          style={[
            styles.input,
            {
              color: palette.textPrimary,
              fontSize: scaleFont(16),
            },
          ]}
          {...rest}
        />

        {isPassword && (
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              setHidePassword((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityLabel={
              hidePassword ? `Show ${label}` : `Hide ${label}`
            }
            accessibilityHint="Toggles password visibility"
            hitSlop={8}
            style={styles.toggleButton}
          >
            <Ionicons
              name={hidePassword ? 'eye-outline' : 'eye-off-outline'}
              size={scaleFont(22)}
              color={palette.textSecondary}
            />
          </Pressable>
        )}
      </View>

      {error ? (
        <View
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          style={styles.errorRow}
        >
          <Ionicons
            name="alert-circle"
            size={scaleFont(16)}
            color={palette.danger}
            style={styles.errorIcon}
          />
          <AccessibleText variant="caption" tone="danger" style={styles.flexText}>
            {error}
          </AccessibleText>
        </View>
      ) : helperText ? (
        <AccessibleText variant="caption" tone="muted" style={styles.helper}>
          {helperText}
        </AccessibleText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: SPACING.md,
  },
  label: {
    marginBottom: SPACING.xs,
  },
  inputContainer: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
  },
  leftIcon: {
    marginRight: SPACING.sm,
  },
  input: {
    flex: 1,
    paddingVertical: SPACING.sm + 2,
  },
  toggleButton: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.xs,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: SPACING.xs,
  },
  errorIcon: {
    marginRight: 6,
  },
  flexText: {
    flex: 1,
  },
  helper: {
    marginTop: SPACING.xs,
  },
});

