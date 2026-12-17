import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { formatRelative, routes } from '@bottega/shared';
import { useFeatures, useMeta, useTickets } from '../../../lib/data';
import { space } from '../../../theme/tokens';
import { Button, Card, Empty, ErrorNote, Group, IconChevron, IconSpark, IconTile, ListRow, Loading, Pill, Screen, Section, Txt } from '../../../ui';

export default function Assistenza() {
  const q = useTickets();
  const meta = useMeta();
  const f = useFeatures();
  return (
    <Screen edges={['top']} title="Assistenza" onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {f.aiDiagnosis ? (
      <Card onPress={() => router.push(routes.diagnosis())} accessibilityHint="Apre la diagnosi guidata" style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}>
        <IconTile size={40}>
          <IconSpark size={22} />
        </IconTile>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt weight="600">Diagnosi guidata</Txt>
          <Txt variant="small" tone="secondary">
            Tre domande per capire che cosa ha il dispositivo e quanto costa ripararlo.
          </Txt>
        </View>
        <IconChevron />
      </Card>
      ) : null}
      {f.supportChat ? (
        <>
          <Txt tone="secondary">{f.aiDiagnosis ? 'Oppure scrivi' : 'Scrivi'} al negozio: ti risponde un tecnico e ti avvisiamo con una notifica.</Txt>
          <Button label="Nuova richiesta" onPress={() => router.push('/assistenza/nuovo')} />
        </>
      ) : (
        <Txt tone="secondary">Per domande, preventivi e appuntamenti chiamaci: ti risponde direttamente il negozio.</Txt>
      )}
      {meta.data ? (
        <Button
          label={`Chiama ${meta.data.supportPhone}`}
          variant={f.supportChat ? 'secondary' : 'primary'}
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
