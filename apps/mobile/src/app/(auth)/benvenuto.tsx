import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useMeta } from '../../lib/data';
import { AppleSignIn, GoogleSignIn } from '../../lib/social';
import { palette, space } from '../../theme/tokens';
import { Button, Card, IconCheck, Screen, SienaFooter, Txt } from '../../ui';

export default function Benvenuto() {
  const meta = useMeta();
  const points = [
    'Consulta lo stato e la cronologia',
    ...(meta.data?.features.bookings ? ['Prenota un appuntamento in negozio'] : []),
    'Trova garanzie e ricevute',
  ];
  const [error, setError] = useState<string | null>(null);

  return (
    <Screen edges={['top', 'bottom']} illustrated title={'Segui la tua\nriparazione'} subtitle="Riparazioni Mac, iPhone e iPad a Siena.">
      <Card style={{ gap: space.m }}>
        {points.map((p) => (
          <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: palette.oroVelo, alignItems: 'center', justifyContent: 'center' }}>
              <IconCheck size={14} color={palette.oro} />
            </View>
            <Txt style={{ flex: 1 }}>{p}</Txt>
          </View>
        ))}
      </Card>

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

      <SienaFooter disclaimer={meta.data?.disclaimer} />
    </Screen>
  );
}
