import * as AppleAuthentication from 'expo-apple-authentication';
import * as Google from 'expo-auth-session/providers/google';
import * as Crypto from 'expo-crypto';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import type { AuthResultDTO } from '@bottega/shared';
import { Button } from '../ui/Button';
import { LogoApple, LogoGoogle } from '../ui/Icons';
import { useTheme } from '../theme/ThemeProvider';
import { radius } from '../theme/tokens';
import { errorMessage, post } from './api';
import { useAuth } from './auth';
import { GOOGLE_CLIENT_IDS } from './config';
import { deviceInfo } from './device';

/**
 * Accesso con Apple e Google. L'app riceve solo l'id token del provider e lo
 * passa all'API, che lo verifica con le chiavi pubbliche del provider.
 */

export function AppleSignIn({ onError }: { onError: (m: string) => void }) {
  const t = useTheme();
  const { signIn } = useAuth();
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAvailable).catch(() => {});
  }, []);
  // Fuori dall'app iPhone l'accesso con Apple non è ancora attivo: il pulsante
  // c'è ma non fa nulla (lo dice a VoiceOver).
  if (!available)
    return <Button label="Continua con Apple" variant="social" icon={<LogoApple />} hint="Non ancora disponibile" onPress={() => {}} />;

  const start = async () => {
    try {
      const nonce = Crypto.randomUUID();
      const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashed,
      });
      if (!cred.identityToken) throw new Error('token mancante');
      const fullName = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ') || undefined;
      const result = await post<AuthResultDTO>(
        '/auth/oauth',
        { provider: 'apple', idToken: cred.identityToken, nonce, fullName, device: deviceInfo() },
        { auth: false },
      );
      await signIn(result);
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return;
      onError(errorMessage(e));
    }
  };

  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
      cornerRadius={radius.bottone}
      style={{ height: t.minTouch, alignSelf: 'stretch' }}
      onPress={start}
    />
  );
}

const googleConfigured = !!(Platform.OS === 'ios' ? GOOGLE_CLIENT_IDS.ios : Platform.OS === 'android' ? GOOGLE_CLIENT_IDS.android : GOOGLE_CLIENT_IDS.web);

/** Compare solo se l'ID client Google per questa piattaforma è configurato. */
export function GoogleSignIn({ onError }: { onError: (m: string) => void }) {
  if (!googleConfigured) return null;
  return <GoogleSignInButton onError={onError} />;
}

function GoogleSignInButton({ onError }: { onError: (m: string) => void }) {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    iosClientId: GOOGLE_CLIENT_IDS.ios,
    androidClientId: GOOGLE_CLIENT_IDS.android,
    webClientId: GOOGLE_CLIENT_IDS.web,
  });

  useEffect(() => {
    if (response?.type !== 'success') {
      if (response) setBusy(false);
      return;
    }
    const idToken = response.params.id_token;
    if (!idToken) return;
    post<AuthResultDTO>('/auth/oauth', { provider: 'google', idToken, nonce: request?.nonce, device: deviceInfo() }, { auth: false })
      .then(signIn)
      .catch((e) => onError(errorMessage(e)))
      .finally(() => setBusy(false));
  }, [response, request, signIn, onError]);

  return (
    <View>
      <Button
        label="Continua con Google"
        variant="social"
        icon={<LogoGoogle />}
        busy={busy}
        disabled={!request}
        onPress={() => {
          setBusy(true);
          promptAsync().catch(() => setBusy(false));
        }}
      />
    </View>
  );
}
