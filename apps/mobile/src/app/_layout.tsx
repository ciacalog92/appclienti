import { BodoniModa_400Regular_Italic } from '@expo-google-fonts/bodoni-moda/400Regular_Italic';
import { BodoniModa_600SemiBold } from '@expo-google-fonts/bodoni-moda/600SemiBold';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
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
import { queryClient } from '../lib/query';
import { ThemeProvider } from '../theme/ThemeProvider';
import { palette } from '../theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});
WebBrowser.maybeCompleteAuthSession();
configureForegroundPresentation();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ BodoniModa_600SemiBold, BodoniModa_400Regular_Italic });
  return (
    <SafeAreaProvider style={{ backgroundColor: palette.nero }}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <PrefsProvider>
            <Root ready={fontsLoaded || !!fontError} />
          </PrefsProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Root({ ready }: { ready: boolean }) {
  const { status } = useAuth();
  const { senior } = usePrefs();
  const loaded = ready && status !== 'loading';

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
