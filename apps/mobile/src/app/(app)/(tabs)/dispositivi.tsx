import { router } from 'expo-router';
import { routes } from '@bottega/shared';
import { useDevices } from '../../../lib/data';
import { Button, Empty, ErrorNote, ListRow, Loading, Pill, Screen, Section } from '../../../ui';

export default function Dispositivi() {
  const q = useDevices();
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isPending ? <Loading /> : null}
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.data && !q.data.length ? (
        <Empty text="Non hai ancora registrato dispositivi. Aggiungi il primo per avere garanzie, batteria e riparazioni in un posto solo." />
      ) : null}
      {q.data?.length ? (
        <Section>
          {q.data.map((d, i) => (
            <ListRow
              key={d.id}
              title={d.nickname ? `${d.model}, ${d.nickname}` : d.model}
              subtitle={[d.battery ? `Batteria ${d.battery.healthPct}%` : null, d.coveredBy ? d.coveredBy.planName : null].filter(Boolean).join(', ') || d.categoryLabel}
              meta={d.serialMasked ? `Seriale ${d.serialMasked}` : d.imeiMasked ? `IMEI ${d.imeiMasked}` : null}
              right={d.activeRepairId ? <Pill label="In laboratorio" /> : d.isPrimary ? <Pill label="Principale" /> : null}
              onPress={() => router.push(routes.device(d.id))}
              last={i === q.data.length - 1}
            />
          ))}
        </Section>
      ) : null}
      <Button label="Aggiungi un dispositivo" variant={q.data?.length ? 'secondary' : 'primary'} onPress={() => router.push('/dispositivi/nuovo')} />
    </Screen>
  );
}
