import { router } from 'expo-router';
import { Linking } from 'react-native';
import { formatRelative, routes } from '@bottega/shared';
import { useMeta, useTickets } from '../../../lib/data';
import { Button, Empty, ErrorNote, Group, ListRow, Loading, Pill, Screen, Section, Txt } from '../../../ui';

export default function Assistenza() {
  const q = useTickets();
  const meta = useMeta();
  return (
    <Screen edges={['top']} title="Assistenza" onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Txt tone="secondary">Scrivi al negozio: ti risponde un tecnico e ti avvisiamo con una notifica.</Txt>
      <Button label="Nuova richiesta" onPress={() => router.push('/assistenza/nuovo')} />
      {meta.data ? (
        <Button
          label={`Chiama ${meta.data.supportPhone}`}
          variant="secondary"
          onPress={() => Linking.openURL(`tel:${meta.data!.supportPhone.replace(/\s/g, '')}`)}
        />
      ) : null}
      <Txt variant="small" tone="tertiary">
        Non ti chiederemo mai password, codici di sblocco, codici OTP o dati della carta, né in chat né al telefono.
      </Txt>

      {q.isPending ? <Loading /> : null}
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.data?.length ? (
        <Section title="Le tue conversazioni">
          <Group>
          {q.data.map((t, i) => (
            <ListRow
              key={t.id}
              title={t.subject}
              subtitle={t.lastMessagePreview}
              meta={`${t.statusLabel}, ${formatRelative(t.updatedAt)}`}
              right={t.unreadForCustomer ? <Pill label="Nuova risposta" /> : null}
              onPress={() => router.push(routes.ticket(t.id))}
              last={i === q.data.length - 1}
            />
          ))}
          </Group>
        </Section>
      ) : q.data ? (
        <Empty text="Nessuna conversazione per ora." />
      ) : null}
    </Screen>
  );
}
