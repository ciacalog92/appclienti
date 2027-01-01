import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../lib/auth';
import { PrefsProvider, usePrefs } from '../lib/prefs';
import { configureForegroundPresentation } from '../lib/push';
import { PushBridge } from '../lib/PushBridge';
import { rememberLinkFromUrl } from '../lib/pendingLink';
import { queryClient } from '../lib/query';
import { ThemeProvider } from '../theme/ThemeProvider';
import { DialogHost } from '../ui/DialogHost';
import { applyScheme, brand, palette, type Scheme } from '../theme/tokens';
import { ClockPlate } from '../ui/dock/ClockPlate';

SplashScreen.preventAutoHideAsync().catch(() => {});
WebBrowser.maybeCompleteAuthSession();
configureForegroundPresentation();
rememberLinkFromUrl();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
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
  const { senior, aspetto } = usePrefs();
  const system = useColorScheme();
  const loaded = status !== 'loading';
  const scheme: Scheme = aspetto === 'auto' ? (system === 'dark' ? 'dark' : 'light') : aspetto;
  // I colori vanno aggiornati prima che i figli li leggano; al cambio l'albero
  // viene rimontato (key) così ogni schermata si ridisegna con il nuovo tema.
  applyScheme(scheme);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.documentElement.style.colorScheme = scheme;
    document.body.style.backgroundColor = palette.nero;
    document.querySelector('meta[name="theme-color"]:not([media])')?.setAttribute('content', brand.fondo);
  }, [scheme]);

  if (!loaded) return null;
  const signedIn = status === 'signedIn';
  return (
    <ThemeProvider key={scheme} senior={senior}>
      <StatusBar style="light" />
      <PushBridge enabled={signedIn} />
      <DialogHost />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.nero } }}>
        <Stack.Protected guard={signedIn} redirectTo={{ name: '(auth)' }}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo={{ name: '(app)' }}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
      <ClockPlate systemDark={system === 'dark'} />
    </ThemeProvider>
  );
}
