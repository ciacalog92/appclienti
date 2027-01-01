import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { AuthResultDTO } from '@bottega/shared';
import { errorMessage, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useMeta } from '../../lib/data';
import { deviceInfo } from '../../lib/device';
import { space } from '../../theme/tokens';
import { Button, Field, Screen, Slip, Txt } from '../../ui';

export default function Accedi() {
  const { signIn } = useAuth();
  const meta = useMeta();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Le credenziali di prova arrivano dall'API solo in modalità demo.
  const demo = meta.data?.demoAccount;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(await post<AuthResultDTO>('/auth/login', { email, password, device: deviceInfo() }, { auth: false }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      {demo ? (
        <Slip style={{ gap: space.s }}>
          <Txt tone="ink" weight="600">
            Account di prova
          </Txt>
          <Txt tone="inkMuted">
            {demo.email}, password {demo.password}. Contiene dispositivi e riparazioni dimostrative.
          </Txt>
          <Button
            label="Usa l’account di prova"
            variant="ink"
            onPress={() => {
              setEmail(demo.email);
              setPassword(demo.password);
            }}
          />
        </Slip>
      ) : null}
      <View style={{ gap: space.l }}>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        {error ? (
          <Txt tone="alert" accessibilityLiveRegion="polite">
            {error}
          </Txt>
        ) : null}
        <Button label="Accedi" busy={busy} disabled={!email || !password} onPress={submit} />
        <Button label="Accedi con un codice" variant="quiet" onPress={() => router.replace('/codice')} />
        <Button label="Crea un account" variant="quiet" onPress={() => router.replace('/registrati')} />
      </View>
    </Screen>
  );
}
