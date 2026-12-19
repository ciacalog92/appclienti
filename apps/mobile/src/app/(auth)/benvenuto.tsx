import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useMeta } from '../../lib/data';
import { AppleSignIn, GoogleSignIn } from '../../lib/social';
import { palette, space } from '../../theme/tokens';
import { Button, IconCheck, Screen, Txt } from '../../ui';

const POINTS = ['Segui la riparazione passo per passo', 'Prenota in negozio con orari veri', 'Garanzie e ricevute sempre a portata'];

export default function Benvenuto() {
  const meta = useMeta();
  const [error, setError] = useState<string | null>(null);

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', gap: space.l, paddingTop: space.huge * 2 }}>
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <Txt variant="display" align="center">
            Bottega Tech
          </Txt>
          <Txt variant="body" tone="secondary" align="center">
            Riparazioni Mac, iPhone e iPad a Siena
          </Txt>
        </View>
      </View>

      <View style={{ gap: space.m, paddingHorizontal: space.s }}>
        {POINTS.map((p) => (
          <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: palette.oroVelo, alignItems: 'center', justifyContent: 'center' }}>
              <IconCheck size={14} color={palette.oro} />
            </View>
            <Txt style={{ flex: 1 }}>{p}</Txt>
          </View>
        ))}
      </View>

      <View style={{ gap: space.m }}>
        <Button label="Accedi con email" onPress={() => router.push('/accedi')} />
        <Button label="Ricevi un codice via SMS o email" variant="secondary" onPress={() => router.push('/codice')} />
        <GoogleSignIn onError={setError} />
        <AppleSignIn onError={setError} />
        {error ? (
          <Txt tone="alert" accessibilityLiveRegion="polite">
            {error}
          </Txt>
        ) : null}
        <Button label="Non hai un account? Creane uno" variant="quiet" onPress={() => router.push('/registrati')} />
      </View>

      {meta.data ? (
        <Txt variant="caption" tone="tertiary" align="center">
          {meta.data.disclaimer}
        </Txt>
      ) : null}
    </Screen>
  );
}
