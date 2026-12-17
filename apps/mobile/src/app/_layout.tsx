import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../lib/auth';
import { PrefsProvider, usePrefs } from '../lib/prefs';
import { configureForegroundPresentation } from '../lib/push';
import { PushBridge } from '../lib/PushBridge';
import { rememberLinkFromUrl } from '../lib/pendingLink';
import { queryClient } from '../lib/query';
import { ThemeProvider } from '../theme/ThemeProvider';
import { palette } from '../theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});
WebBrowser.maybeCompleteAuthSession();
configureForegroundPresentation();
rememberLinkFromUrl();

export default function RootLayout() {
  return (
    <SafeAreaProvider style={{ backgroundColor: palette.nero }}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <PrefsProvider>
            <Root />
          </PrefsProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Root() {
  const { status } = useAuth();
  const { senior } = usePrefs();
  const loaded = status !== 'loading';

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  if (!loaded) return null;
  const signedIn = status === 'signedIn';
  return (
    <ThemeProvider senior={senior}>
      <StatusBar style="light" />
      <PushBridge enabled={signedIn} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.nero } }}>
        <Stack.Protected guard={signedIn} redirectTo={{ name: '(auth)' }}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo={{ name: '(app)' }}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
