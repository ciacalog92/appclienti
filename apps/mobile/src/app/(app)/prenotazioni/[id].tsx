import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { formatTime, formatWeekday, type BookingDTO, type SignedLinkDTO } from '@bottega/shared';
import { errorMessage, patch, post } from '../../../lib/api';
import { useBooking, useSlots } from '../../../lib/data';
import { confirm } from '../../../lib/dialog';
import { openUrl } from '../../../lib/documents';
import { refreshAfterChange } from '../../../lib/query';
import { palette, space } from '../../../theme/tokens';
import { Button, EstimateSlip, Loading, Pill, Screen, ScreenState, Section, Slip, SlotPicker, Txt } from '../../../ui';

export default function Prenotazione() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useBooking(id);
  const [changing, setChanging] = useState(false);
  const [slotId, setSlotId] = useState<string | null>(null);
  const slots = useSlots(changing ? (q.data?.location.id ?? null) : null, q.data?.serviceMode ?? 'in_store');

  const reschedule = useMutation({
    mutationFn: () => patch<BookingDTO>(`/bookings/${id}`, { slotId }),
    onSuccess: () => {
      setChanging(false);
      setSlotId(null);
      return refreshAfterChange();
    },
  });
  const cancel = useMutation({
    mutationFn: () => post<BookingDTO>(`/bookings/${id}/cancel`),
    onSuccess: () => refreshAfterChange(),
  });
  const calendar = useMutation({
    mutationFn: () => post<SignedLinkDTO>(`/bookings/${id}/calendar-link`),
    onSuccess: (link) => openUrl(link.url),
  });

  if (!q.data) return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  const b = q.data;
  const active = b.status === 'requested' || b.status === 'confirmed';
  const error = reschedule.error ?? cancel.error ?? calendar.error;

  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <View style={{ gap: space.s }}>
        <Pill label={b.statusLabel} kind={b.status === 'cancelled' ? 'neutral' : 'success'} />
        <Txt serif variant="h1">
          {formatWeekday(b.startsAt)}
        </Txt>
        <Txt variant="lead" tabular>
          Ore {formatTime(b.startsAt)}–{formatTime(b.endsAt)}, {b.serviceModeLabel.toLowerCase()}
        </Txt>
        <Txt tone="secondary">
          {b.device.model}: {b.problemLabel.toLowerCase()}
        </Txt>
        {b.problemDescription ? <Txt tone="secondary">“{b.problemDescription}”</Txt> : null}
      </View>

      <Section title="Dove">
        <Txt weight="600">{b.location.name}</Txt>
        <Txt tone="secondary">{b.location.address}</Txt>
        {b.location.openingHours.map((h) => (
          <Txt key={h} variant="small" tone="tertiary">
            {h}
          </Txt>
        ))}
        <Button label={`Chiama ${b.location.phone}`} variant="quiet" full={false} onPress={() => Linking.openURL(`tel:${b.location.phone.replace(/\s/g, '')}`)} />
      </Section>

      {b.checklist.length && active ? (
        <Section title="Prima di venire">
          <View accessibilityRole="list" style={{ gap: space.s }}>
            {b.checklist.map((item) => (
              <View key={item} style={{ flexDirection: 'row', gap: space.m }}>
                <View style={{ width: 6, height: 6, marginTop: 9, backgroundColor: palette.oro }} />
                <Txt style={{ flex: 1 }}>{item}</Txt>
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      {b.estimate ? (
        <Section title="Stima">
          <EstimateSlip estimate={b.estimate} />
        </Section>
      ) : null}

      {active ? (
        <Section title="Gestisci">
          <Button label="Aggiungi al calendario" variant="secondary" busy={calendar.isPending} onPress={() => calendar.mutate()} />
          {changing ? (
            <Slip style={{ gap: space.l }}>
              <Txt tone="ink" weight="600">
                Scegli il nuovo orario
              </Txt>
              {slots.isPending ? <Loading /> : null}
              {slots.data ? (
                <View style={{ backgroundColor: palette.neroRialzato2, padding: space.m, borderRadius: 14 }}>
                  <SlotPicker slots={slots.data} value={slotId} onChange={setSlotId} />
                </View>
              ) : null}
              <Button label="Conferma il nuovo orario" variant="primary" disabled={!slotId} busy={reschedule.isPending} onPress={() => reschedule.mutate()} />
              <Button label="Lascia com’è" variant="secondary" onPress={() => setChanging(false)} />
            </Slip>
          ) : b.canModify ? (
            <Button label="Cambia giorno o orario" variant="secondary" onPress={() => setChanging(true)} />
          ) : null}
          {b.canCancel ? (
            <Button
              label="Annulla la prenotazione"
              variant="danger"
              busy={cancel.isPending}
              onPress={async () => {
                if (await confirm('Annullare la prenotazione?', 'L’orario torna disponibile per altri clienti.', 'Annulla prenotazione', true)) cancel.mutate();
              }}
            />
          ) : null}
          {!b.canModify && !b.canCancel ? (
            <Txt tone="secondary">A ridosso dell’appuntamento non si può più cambiare dall’app: chiama il negozio.</Txt>
          ) : null}
        </Section>
      ) : null}

      {error ? <Txt tone="alert">{errorMessage(error)}</Txt> : null}
    </Screen>
  );
}
