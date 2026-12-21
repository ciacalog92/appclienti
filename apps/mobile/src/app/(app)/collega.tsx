import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { routes } from '@bottega/shared';
import { errorMessage, post } from '../../lib/api';
import { clearPendingLink } from '../../lib/pendingLink';
import { refreshAfterChange } from '../../lib/query';
import { space } from '../../theme/tokens';
import { Button, Card, Field, Screen, Slip, Txt } from '../../ui';

/** Formato mostrato: ABCD-2345. Solo lettere e cifre che non si confondono. */
function format(raw: string): string {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

/** Collega una riparazione lasciata in negozio con il codice della ricevuta. */
export default function Collega() {
  const params = useLocalSearchParams<{ c?: string }>();
  const [code, setCode] = useState(() => format(params.c ?? ''));
  useEffect(() => clearPendingLink(), []);

  const link = useMutation({
    mutationFn: (c: string) => post<{ repairId: string; alreadyLinked: boolean }>('/repairs/link', { code: c }),
    onSuccess: async (r) => {
      await refreshAfterChange();
      router.replace(routes.repair(r.repairId));
    },
  });
  const ready = code.replace('-', '').length === 8;

  return (
    <Screen illustrated title={'Segui la tua\nriparazione'} subtitle="Usa il codice sulla ricevuta del negozio.">
      <Card style={{ gap: space.l }}>
        <Field
          label="Codice della ricevuta"
          hint="8 caratteri, per esempio ABCD-2345"
          value={code}
          onChangeText={(v) => setCode(format(v))}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          maxLength={9}
          returnKeyType="go"
          onSubmitEditing={() => ready && !link.isPending && link.mutate(code)}
          error={link.error ? errorMessage(link.error) : undefined}
          style={{ fontSize: 20, lineHeight: 28, letterSpacing: 2, textAlign: 'center' }}
        />
        <Button label="Collega riparazione" disabled={!ready} busy={link.isPending} onPress={() => link.mutate(code)} />
      </Card>
      <Slip style={{ gap: space.s }}>
        <Txt tone="ink" weight="600">
          Che cosa vedi dopo
        </Txt>
        <Txt tone="inkMuted">Ogni passaggio della riparazione, dalla diagnosi al ritiro, e un avviso quando il dispositivo è pronto.</Txt>
        <Txt tone="inkMuted">Il codice collega la riparazione solo al tuo account: non condividerlo.</Txt>
      </Slip>
    </Screen>
  );
}
