import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  PROBLEM_CATEGORIES,
  PROBLEM_CATEGORY_LABELS,
  SERVICE_MODE_LABELS,
  formatTime,
  formatWeekday,
  routes,
  type BookingDTO,
  type ProblemCategory,
  type ServiceMode,
} from '@bottega/shared';
import { errorMessage, post } from '../../lib/api';
import { useDevices, useEstimate, useLocations, useSlots } from '../../lib/data';
import { refreshAfterChange } from '../../lib/query';
import { space } from '../../theme/tokens';
import { Button, Choices, ErrorNote, EstimateSlip, Field, Loading, Screen, Slip, SlotPicker, Step, Txt } from '../../ui';

/**
 * Prenotazione in un'unica pagina a passi: dispositivo, problema, stima dal
 * listino, sede e modalità, giorno e ora reali dal gestionale, riepilogo.
 */
export default function Prenota() {
  const params = useLocalSearchParams<{ deviceId?: string; problem?: string; description?: string }>();
  const devices = useDevices();
  const locations = useLocations();
  const [deviceId, setDeviceId] = useState<string | null>(params.deviceId ?? null);
  const [problem, setProblem] = useState<ProblemCategory | null>(
    PROBLEM_CATEGORIES.includes(params.problem as ProblemCategory) ? (params.problem as ProblemCategory) : null,
  );
  const [description, setDescription] = useState(typeof params.description === 'string' ? params.description.slice(0, 1000) : '');
  const [locationId, setLocationId] = useState<string | null>(null);
  const [mode, setMode] = useState<ServiceMode>('in_store');
  const [slotId, setSlotId] = useState<string | null>(null);

  const estimate = useEstimate(deviceId, problem);
  const slots = useSlots(locationId, mode);
  const location = locations.data?.find((l) => l.id === locationId) ?? null;
  const slot = slots.data?.find((s) => s.id === slotId) ?? null;
  const device = devices.data?.find((d) => d.id === deviceId) ?? null;

  useEffect(() => {
    if (!locationId && locations.data?.length === 1) setLocationId(locations.data[0]!.id);
  }, [locations.data, locationId]);
  useEffect(() => {
    if (!deviceId && devices.data?.length === 1) setDeviceId(devices.data[0]!.id);
  }, [devices.data, deviceId]);
  useEffect(() => setSlotId(null), [locationId, mode]);

  const book = useMutation({
    mutationFn: () =>
      post<BookingDTO>('/bookings', {
        deviceId,
        problemCategory: problem,
        problemDescription: description.trim(),
        locationId,
        serviceMode: mode,
        slotId,
      }),
    onSuccess: async (b) => {
      await refreshAfterChange();
      router.replace(routes.booking(b.id));
    },
  });

  if (devices.isPending || locations.isPending) return <Screen><Loading /></Screen>;
  if (devices.error || locations.error) return <Screen><ErrorNote error={devices.error ?? locations.error} onRetry={() => { devices.refetch(); locations.refetch(); }} /></Screen>;

  const ready = deviceId && problem && locationId && slotId;

  return (
    <Screen
      footer={
        ready ? (
          <Button label="Conferma la prenotazione" busy={book.isPending} onPress={() => book.mutate()} />
        ) : undefined
      }
    >
      <Step n={1} title="Quale dispositivo?" done={!!deviceId}>
        {devices.data?.length ? (
          <Choices
            label="Dispositivo"
            wrap={false}
            options={devices.data.map((d) => ({ value: d.id, label: d.model, detail: d.nickname ?? d.categoryLabel }))}
            value={deviceId}
            onChange={setDeviceId}
          />
        ) : (
          <Txt tone="secondary">Prima aggiungi il dispositivo da riparare.</Txt>
        )}
        <Button label="Aggiungi un altro dispositivo" variant="quiet" full={false} onPress={() => router.push('/dispositivi/nuovo')} />
      </Step>

      <Step n={2} title="Che problema ha?" done={!!problem}>
        <Choices
          label="Problema"
          options={PROBLEM_CATEGORIES.map((p) => ({ value: p, label: PROBLEM_CATEGORY_LABELS[p] }))}
          value={problem}
          onChange={setProblem}
        />
        <Field
          label="Raccontaci cosa succede (facoltativo)"
          hint="Non scrivere password o codici di sblocco: in negozio non servono per la maggior parte delle riparazioni."
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={1000}
        />
      </Step>

      {deviceId && problem ? (
        <Step n={3} title="Quanto costa, indicativamente" done={!!estimate.data}>
          {estimate.isPending ? <Loading /> : null}
          {estimate.error ? <ErrorNote error={estimate.error} onRetry={() => estimate.refetch()} /> : null}
          {estimate.data ? <EstimateSlip estimate={estimate.data} /> : null}
        </Step>
      ) : null}

      <Step n={4} title="Dove e come" done={!!locationId}>
        {(locations.data?.length ?? 0) > 1 ? (
          <Choices
            label="Sede"
            wrap={false}
            options={(locations.data ?? []).map((l) => ({ value: l.id, label: l.name, detail: l.address }))}
            value={locationId}
            onChange={setLocationId}
          />
        ) : location ? (
          <Txt tone="secondary">
            {location.name}, {location.address}
          </Txt>
        ) : null}
        {location ? (
          <Choices
            label="Modalità"
            wrap={false}
            options={location.serviceModes.map((m) => ({ value: m, label: SERVICE_MODE_LABELS[m] }))}
            value={mode}
            onChange={setMode}
          />
        ) : null}
      </Step>

      {locationId ? (
        <Step n={5} title="Giorno e ora" done={!!slotId}>
          {slots.isPending ? <Loading /> : null}
          {slots.error ? <ErrorNote error={slots.error} onRetry={() => slots.refetch()} /> : null}
          {slots.data ? <SlotPicker key={`${locationId}-${mode}`} slots={slots.data} value={slotId} onChange={setSlotId} /> : null}
        </Step>
      ) : null}

      {ready && device && slot && location ? (
        <Step n={6} title="Riepilogo">
          <Slip style={{ gap: space.xs }}>
            <Txt tone="ink" variant="lead" weight="600">
              {formatWeekday(slot.startsAt)}, ore {formatTime(slot.startsAt)}
            </Txt>
            <Txt tone="inkMuted">{SERVICE_MODE_LABELS[mode]}, {location.name}</Txt>
            <Txt tone="inkMuted">
              {device.model}: {PROBLEM_CATEGORY_LABELS[problem!].toLowerCase()}
            </Txt>
            <Txt tone="inkMuted" variant="small" style={{ marginTop: space.s }}>
              Dopo la conferma trovi cosa portare e i promemoria (backup, Trova il mio) nella pagina della prenotazione.
            </Txt>
          </Slip>
        </Step>
      ) : null}

      {book.error ? (
        <View accessibilityLiveRegion="polite">
          <Txt tone="alert">{errorMessage(book.error)}</Txt>
        </View>
      ) : null}
    </Screen>
  );
}
