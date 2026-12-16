import React, { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getApiBaseUrl, safeGoBack, safeCheckCanGoBack, syncNavigationPathname } from '@/services';
import {
  AccessibilityProvider,
  AuthProvider,
  EmergencyProvider,
  MemoryProvider,
  SmartNavigationProvider,
  VoiceCommandProvider,
  useAccessibility,
} from '@/hooks';

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

function RootNavigator() {
  const { palette, settings } = useAccessibility();
  const pathname = usePathname();

  useEffect(() => {
    if (__DEV__) {
      console.log('[VisionMate] Startup API Base URL:', getApiBaseUrl() ?? 'NOT_CONFIGURED');
    }
  }, []);

  useEffect(() => {
    syncNavigationPathname(pathname);
  }, [pathname]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const clean = (pathname || '/').replace(/\/+$/, '') || '/';
      if (clean === '/' || clean === '/dashboard' || clean === '/login' || clean === '/onboarding') {
        return false;
      }
      const outcome = safeGoBack('/dashboard', clean);
      return outcome.wentBack || outcome.duplicateIgnored;
    });
    return () => sub.remove();
  }, [pathname]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.background },
        animation: settings.reduceMotion ? 'none' : 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="dashboard" />
      <Stack.Screen name="voice-assistant" />
      <Stack.Screen name="vision" />
      <Stack.Screen name="document-reader" />
      <Stack.Screen name="work-assistant" />
      <Stack.Screen name="navigation" />
      <Stack.Screen name="smart-memory" />
      <Stack.Screen name="emergency-sos" />
      <Stack.Screen name="conversation-history" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="accessibility-settings" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AccessibilityProvider>
        <AuthProvider>
          <MemoryProvider>
            <EmergencyProvider>
              <SmartNavigationProvider>
                <VoiceCommandProvider>
                  <RootNavigator />
                </VoiceCommandProvider>
              </SmartNavigationProvider>
            </EmergencyProvider>
          </MemoryProvider>
        </AuthProvider>
      </AccessibilityProvider>
    </SafeAreaProvider>
  );
}

