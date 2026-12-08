import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING } from '@/constants';
import { useAccessibility } from '../hooks/AccessibilityContext';
import { GlobalVoiceBar } from './GlobalVoiceBar';

interface AccessibleScreenProps {
  children: React.ReactNode;
  title?: string;
  scroll?: boolean;
  keyboardAware?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  footer?: React.ReactNode;
  showGlobalVoice?: boolean;
}

/**
 * Base screen container applying VisionMate's dark navy/blue gradient (or high-contrast
 * / light theme), safe area insets, adaptive status bar, responsive web max-width,
 * and optional scroll container.
 */
export function AccessibleScreen({
  children,
  title,
  scroll = true,
  keyboardAware = false,
  contentStyle,
  footer,
  showGlobalVoice = true,
}: AccessibleScreenProps) {
  const { palette } = useAccessibility();

  const innerContent = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.scrollContent, styles.responsiveWidth, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.staticContent, styles.responsiveWidth, contentStyle]}>
      {children}
    </View>
  );

  const footerNode = footer ? (
    <View style={styles.responsiveWidth}>{footer}</View>
  ) : null;

  const globalVoiceNode = showGlobalVoice ? <GlobalVoiceBar /> : null;

  const body = keyboardAware ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {innerContent}
      {footerNode}
      {globalVoiceNode}
    </KeyboardAvoidingView>
  ) : (
    <View style={styles.flex}>
      {innerContent}
      {footerNode}
      {globalVoiceNode}
    </View>
  );

  const pageTitle = title ? `${title} | VisionMate` : 'VisionMate';

  return (
    <LinearGradient
      colors={palette.backgroundGradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.flex}
    >
      {Platform.OS === 'web' && (
        <Head>
          <title>{pageTitle}</title>
        </Head>
      )}
      <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} />
      <SafeAreaView style={styles.flex} edges={['top', 'left', 'right', 'bottom']}>
        {body}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  responsiveWidth: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  staticContent: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
  },
});
