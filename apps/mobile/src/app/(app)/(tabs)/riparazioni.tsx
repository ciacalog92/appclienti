import { router } from 'expo-router';
import { REPAIR_TERMINAL_STATUSES, formatDate, formatTime, formatWeekday, routes } from '@bottega/shared';
import { useBookings, useFeatures, useRepairs } from '../../../lib/data';
import { Button, Empty, ErrorNote, Group, ListRow, Loading, Pill, Screen, Section } from '../../../ui';

export default function Riparazioni() {
  const repairs = useRepairs();
  const features = useFeatures();
  const bookings = useBookings();
  const upcoming = (bookings.data ?? []).filter((b) => b.status === 'requested' || b.status === 'confirmed');
  const open = (repairs.data ?? []).filter((r) => !REPAIR_TERMINAL_STATUSES.includes(r.status));
  const closed = (repairs.data ?? []).filter((r) => REPAIR_TERMINAL_STATUSES.includes(r.status));
  const loading = repairs.isPending || bookings.isPending;

  return (
    <Screen tabRoot illustrated title="Riparazioni" onRefresh={() => Promise.all([repairs.refetch(), bookings.refetch()])} refreshing={repairs.isRefetching || bookings.isRefetching}>
      {features.linkRepairByCode ? (
        <Button label="Collega una riparazione" onPress={() => router.push('/collega')} hint="Inserisci il codice stampato sulla ricevuta del negozio" />
      ) : null}
      {features.bookings ? (
        <Button label="Prenota una riparazione" variant={features.linkRepairByCode ? 'secondary' : 'primary'} onPress={() => router.push(routes.newBooking())} />
      ) : null}
      {loading ? <Loading /> : null}
      {repairs.error ? <ErrorNote error={repairs.error} onRetry={() => repairs.refetch()} /> : null}

      {upcoming.length ? (
        <Section title="Appuntamenti">
          <Group>
          {upcoming.map((b, i) => (
            <ListRow
              key={b.id}
              title={`${formatWeekday(b.startsAt)}, ore ${formatTime(b.startsAt)}`}
              subtitle={`${b.device.model}: ${b.problemLabel.toLowerCase()}`}
              meta={b.serviceModeLabel}
              right={<Pill label={b.statusLabel} />}
              onPress={() => router.push(routes.booking(b.id))}
              last={i === upcoming.length - 1}
            />
          ))}
          </Group>
        </Section>
      ) : null}

      {open.length ? (
        <Section title="In corso">
          <Group>
          {open.map((r, i) => (
            <ListRow
              key={r.id}
              title={r.device.model}
              subtitle={r.statusDescription}
              meta={`Pratica ${r.code}`}
              right={<Pill label={r.needsAction ? 'Rispondi' : r.statusLabel} kind={r.needsAction ? 'action' : 'neutral'} />}
              onPress={() => router.push(routes.repair(r.id))}
              last={i === open.length - 1}
            />
          ))}
          </Group>
        </Section>
      ) : null}

      {closed.length ? (
        <Section title="Concluse">
          <Group>
          {closed.map((r, i) => (
            <ListRow
              key={r.id}
              title={r.device.model}
              subtitle={r.problemSummary}
              meta={`${r.statusLabel} il ${formatDate(r.completedAt ?? r.intakeAt)}`}
              onPress={() => router.push(routes.repair(r.id))}
              last={i === closed.length - 1}
            />
          ))}
          </Group>
        </Section>
      ) : null}

      {!loading && !upcoming.length && !repairs.data?.length ? (
        <Empty
          text={
            features.linkRepairByCode
              ? 'Hai lasciato un dispositivo in negozio? Collega la riparazione con il codice sulla ricevuta: qui vedi ogni passaggio fino al ritiro.'
              : 'Qui trovi appuntamenti e riparazioni. Prenota quando ti serve: ti avvisiamo noi a ogni passaggio.'
          }
        />
      ) : null}
    </Screen>
  );
}
