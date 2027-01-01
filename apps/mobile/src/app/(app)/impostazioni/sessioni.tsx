import { useMutation } from '@tanstack/react-query';
import { formatRelative } from '@bottega/shared';
import { del, errorMessage } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { useSessions } from '../../../lib/data';
import { confirm } from '../../../lib/dialog';
import { refreshAfterChange } from '../../../lib/query';
import { Button, ErrorNote, Group, ListRow, Loading, Pill, Screen, Section, Txt } from '../../../ui';

const PLATFORM = { ios: 'iPhone o iPad', android: 'Android', web: 'Browser' } as const;

export default function Sessioni() {
  const q = useSessions();
  const { signOutEverywhere } = useAuth();
  const revoke = useMutation({
    mutationFn: (id: string) => del(`/auth/sessions/${id}`),
    onSuccess: () => refreshAfterChange(),
  });
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Txt tone="secondary">Se non riconosci un accesso, chiudilo e cambia la password.</Txt>
      {q.isPending ? <Loading /> : null}
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : null}
      <Section>
        <Group>
          {q.data?.map((s, i) => (
            <ListRow
              key={s.id}
              title={s.deviceName}
              subtitle={`${PLATFORM[s.platform]}, ultimo uso ${formatRelative(s.lastUsedAt)}`}
              right={
                s.current ? (
                  <Pill label="Questo dispositivo" />
                ) : (
                  <Button
                    label="Chiudi"
                    variant="quiet"
                    full={false}
                    hint={`Chiude l’accesso da ${s.deviceName}`}
                    onPress={async () => {
                      if (await confirm('Chiudere la sessione?', `${s.deviceName} dovrà accedere di nuovo.`, 'Chiudi', true)) revoke.mutate(s.id);
                    }}
                  />
                )
              }
              last={i === q.data.length - 1}
            />
          ))}
        </Group>
      </Section>
      {revoke.error ? <Txt tone="alert">{errorMessage(revoke.error)}</Txt> : null}
      <Button
        label="Esci da tutti i dispositivi"
        variant="danger"
        onPress={async () => {
          if (await confirm('Uscire ovunque?', 'Chiudiamo l’accesso su tutti i dispositivi, compreso questo.', 'Esci ovunque', true)) await signOutEverywhere().catch(() => {});
        }}
      />
    </Screen>
  );
}
