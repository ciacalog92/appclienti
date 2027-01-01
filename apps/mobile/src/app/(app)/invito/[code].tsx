import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { routes, type OrgDetailDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { refreshAfterChange } from '../../../lib/query';
import { space } from '../../../theme/tokens';
import { Button, Card, Screen, Txt } from '../../../ui';

/** Aperta dal link d'invito: chiede conferma prima di entrare nel gruppo. */
export default function Invito() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const join = useMutation({
    mutationFn: () => post<OrgDetailDTO>('/invites/accept', { code }),
    onSuccess: async (org) => {
      await refreshAfterChange();
      router.replace(routes.org(org.id));
    },
  });
  return (
    <Screen>
      <Card style={{ gap: space.m }}>
        <Txt variant="h2">Entrare nel gruppo?</Txt>
        <Txt tone="secondary">
          Hai ricevuto un invito con il codice {code}. Entrando, il titolare del gruppo vede il tuo nome e i dispositivi che ti assegna, non gli altri tuoi dispositivi. Puoi uscire quando vuoi.
        </Txt>
        {join.error ? <Txt tone="alert">{errorMessage(join.error)}</Txt> : null}
        <Button label="Entra nel gruppo" busy={join.isPending} onPress={() => join.mutate()} />
        <Button label="Non ora" variant="quiet" onPress={() => router.replace(routes.orgs())} />
      </Card>
    </Screen>
  );
}
