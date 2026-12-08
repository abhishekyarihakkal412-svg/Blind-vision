import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LANGUAGE_LIST, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { SupportedLanguage } from '@/types';
import { AccessibleText } from './AccessibleText';

interface LanguageSelectorProps {
  selectedLanguage: SupportedLanguage;
  onSelect: (language: SupportedLanguage) => void;
  title?: string;
}

/**
 * Accessible radio-group style language selector supporting English, Kannada, and Hindi.
 */
export function LanguageSelector({
  selectedLanguage,
  onSelect,
  title = 'Preferred Language',
}: LanguageSelectorProps) {
  const { palette, scaleFont, triggerHaptic } = useAccessibility();

  return (
    <View style={styles.container} accessibilityRole="radiogroup">
      {title ? (
        <AccessibleText variant="label" style={styles.title}>
          {title}
        </AccessibleText>
      ) : null}

      <View style={styles.list}>
        {LANGUAGE_LIST.map((lang) => {
          const isSelected = lang.code === selectedLanguage;
          return (
            <Pressable
              key={lang.code}
              onPress={() => {
                triggerHaptic('light');
                onSelect(lang.code);
              }}
              accessibilityRole="radio"
              accessibilityLabel={`${lang.name} (${lang.nativeName})`}
              accessibilityState={{ selected: isSelected, checked: isSelected }}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: isSelected
                    ? palette.surfaceElevated
                    : pressed
                      ? palette.surfacePressed
                      : palette.surface,
                  borderColor: isSelected ? palette.primary : palette.border,
                  borderWidth: isSelected || palette.highContrast ? 2 : 1,
                },
              ]}
            >
              <View style={styles.optionText}>
                <AccessibleText variant="subheading" bold={isSelected}>
                  {lang.nativeName}
                </AccessibleText>
                <AccessibleText variant="caption" tone="secondary">
                  {lang.name}
                </AccessibleText>
              </View>

              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={scaleFont(24)}
                color={isSelected ? palette.primary : palette.textMuted}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: SPACING.md,
  },
  title: {
    marginBottom: SPACING.sm,
  },
  list: {
    gap: SPACING.sm,
  },
  option: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionText: {
    flex: 1,
  },
});

