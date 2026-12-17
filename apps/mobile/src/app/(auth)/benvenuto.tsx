import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useMeta } from '../../lib/data';
import { usePrefs } from '../../lib/prefs';
import { AppleSignIn, GoogleSignIn } from '../../lib/social';
import { space } from '../../theme/tokens';
import { Button, Insegna, Screen, ToggleRow, Txt } from '../../ui';

export default function Benvenuto() {
  const meta = useMeta();
  const { senior, setSenior } = usePrefs();
  const [error, setError] = useState<string | null>(null);

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ paddingTop: space.xxl }}>
        <Insegna />
      </View>
      <Txt variant="lead" tone="secondary">
        Segui le riparazioni di Mac, iPhone e iPad, prenota in negozio e tieni in ordine garanzie e ricevute.
      </Txt>

      <View style={{ gap: space.m }}>
        <Button label="Accedi con email" onPress={() => router.push('/accedi')} />
        <Button label="Ricevi un codice via SMS o email" variant="secondary" onPress={() => router.push('/codice')} />
        <AppleSignIn onError={setError} />
        <GoogleSignIn onError={setError} />
        {error ? (
          <Txt tone="alert" accessibilityLiveRegion="polite">
            {error}
          </Txt>
        ) : null}
        <Button label="Crea un account" variant="quiet" onPress={() => router.push('/registrati')} />
      </View>

      <ToggleRow
        label="Testo grande"
        detail="Caratteri e pulsanti più ampi in tutta l’app."
        value={senior}
        onChange={(v) => setSenior(v).catch(() => {})}
      />

      {meta.data ? (
        <Txt variant="small" tone="tertiary">
          {meta.data.disclaimer}
        </Txt>
      ) : null}
    </Screen>
  );
}
