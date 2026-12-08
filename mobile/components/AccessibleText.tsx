import React from 'react';
import { StyleSheet, Text, TextProps } from 'react-native';
import { useAccessibility } from '@/hooks';

export type TextVariant =
  | 'hero'
  | 'title'
  | 'heading'
  | 'subheading'
  | 'body'
  | 'label'
  | 'caption';

export type TextTone = 'primary' | 'secondary' | 'muted' | 'accent' | 'danger' | 'onPrimary';

interface AccessibleTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  bold?: boolean;
  center?: boolean;
}

const BASE_TYPOGRAPHY: Record<
  TextVariant,
  { size: number; lineHeightMultiplier: number; weight: '400' | '500' | '600' | '700' | '800' }
> = {
  hero: { size: 32, lineHeightMultiplier: 1.24, weight: '800' },
  title: { size: 26, lineHeightMultiplier: 1.26, weight: '700' },
  heading: { size: 20, lineHeightMultiplier: 1.3, weight: '700' },
  subheading: { size: 17, lineHeightMultiplier: 1.36, weight: '600' },
  body: { size: 16, lineHeightMultiplier: 1.45, weight: '400' },
  label: { size: 15, lineHeightMultiplier: 1.35, weight: '600' },
  caption: { size: 14, lineHeightMultiplier: 1.4, weight: '500' },
};

/**
 * Typography primitive that scales dynamically with the user's AccessibilitySettings
 * fontScale and adapts to dark, light, and high-contrast palettes.
 */
export function AccessibleText({
  variant = 'body',
  tone = 'primary',
  bold,
  center,
  style,
  accessibilityRole,
  children,
  ...rest
}: AccessibleTextProps) {
  const { palette, scaleFont } = useAccessibility();
  const config = BASE_TYPOGRAPHY[variant];
  const fontSize = scaleFont(config.size);
  const lineHeight = Math.round(fontSize * config.lineHeightMultiplier);

  const colorMap: Record<TextTone, string> = {
    primary: palette.textPrimary,
    secondary: palette.textSecondary,
    muted: palette.textMuted,
    accent: palette.secondary,
    danger: palette.danger,
    onPrimary: palette.primaryText,
  };

  const inferredRole =
    accessibilityRole ??
    (variant === 'hero' || variant === 'title' || variant === 'heading'
      ? 'header'
      : undefined);

  return (
    <Text
      accessibilityRole={inferredRole}
      style={[
        {
          fontSize,
          lineHeight,
          fontWeight: bold ? '700' : config.weight,
          color: colorMap[tone],
          textAlign: center ? 'center' : 'left',
        },
        styles.base,
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    letterSpacing: 0.15,
  },
});

