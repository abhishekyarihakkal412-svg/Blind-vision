import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { DashboardFeature } from '@/types';
import { AccessibleText } from './AccessibleText';

interface FeatureCardProps {
  feature: DashboardFeature;
  onPress: (feature: DashboardFeature) => void;
}

/**
 * High-contrast, large touch-target feature card for the VisionMate Main Dashboard.
 */
export function FeatureCard({ feature, onPress }: FeatureCardProps) {
  const { palette, scaleFont, triggerHaptic } = useAccessibility();

  const handlePress = () => {
    triggerHaptic('light');
    onPress(feature);
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${feature.title}. ${feature.subtitle}`}
      accessibilityHint={feature.accessibilityHint}
      style={({ pressed }) => [
        styles.wrapper,
        {
          borderColor: pressed ? palette.borderFocused : palette.border,
          borderWidth: palette.highContrast ? 2 : 1.25,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
      ]}
    >
      <LinearGradient
        colors={palette.cardGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <View style={styles.row}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: palette.highContrast
                  ? palette.surfaceElevated
                  : `${feature.accentColor}22`,
                borderColor: palette.highContrast
                  ? palette.border
                  : `${feature.accentColor}55`,
              },
            ]}
          >
            <Ionicons
              name={feature.icon}
              size={scaleFont(28)}
              color={
                palette.highContrast ? palette.primary : feature.accentColor
              }
            />
          </View>

          <View style={styles.textContainer}>
            <View style={styles.titleRow}>
              <AccessibleText variant="heading" style={styles.title}>
                {feature.title}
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
                  {feature.targetPhase}
                </AccessibleText>
              </View>
            </View>

            <AccessibleText
              variant="body"
              tone="secondary"
              style={styles.subtitle}
            >
              {feature.subtitle}
            </AccessibleText>
          </View>

          <Ionicons
            name="chevron-forward"
            size={scaleFont(22)}
            color={palette.textMuted}
            style={styles.chevron}
          />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  card: {
    padding: SPACING.md + 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  textContainer: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  title: {
    flexShrink: 1,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  subtitle: {
    marginTop: 2,
  },
  chevron: {
    marginLeft: SPACING.xs,
  },
});

