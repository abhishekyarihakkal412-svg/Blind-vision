import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  AccessibilityProvider,
  AuthProvider,
  SmartNavigationProvider,
  VoiceCommandProvider,
  useAccessibility,
} from '@/hooks';

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

function RootNavigator() {
  const { palette, settings } = useAccessibility();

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
          <SmartNavigationProvider>
            <VoiceCommandProvider>
              <RootNavigator />
            </VoiceCommandProvider>
          </SmartNavigationProvider>
        </AuthProvider>
      </AccessibilityProvider>
    </SafeAreaProvider>
  );
}

