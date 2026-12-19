import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { formatRelative, routes, type ConsentDTO, type DiagnosisDTO } from '@bottega/shared';
import { errorMessage, post, put } from '../../../lib/api';
import { keys, useConsents, useDevices, useDiagnoses } from '../../../lib/data';
import { queryClient, refreshAfterChange } from '../../../lib/query';
import { space } from '../../../theme/tokens';
import { Button, Card, Choices, Empty, Field, Group, IconSpark, IconTile, ListRow, Loading, Pill, Screen, ScreenState, Section, Txt } from '../../../ui';

/** Avvio della diagnosi guidata: consenso AI, dispositivo, descrizione. */
export default function NuovaDiagnosi() {
  const params = useLocalSearchParams<{ deviceId?: string }>();
  const consents = useConsents();
  const devices = useDevices();
  const history = useDiagnoses();
  const [deviceId, setDeviceId] = useState<string | null>(params.deviceId ?? null);
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!deviceId && devices.data?.length) setDeviceId(devices.data[0]!.id);
  }, [devices.data, deviceId]);

  const grant = useMutation({
    mutationFn: () => put<ConsentDTO[]>('/me/consents', { kind: 'ai_processing', granted: true }),
    onSuccess: (list) => queryClient.setQueryData(keys.consents, list),
  });
  const start = useMutation({
    mutationFn: () => post<DiagnosisDTO>('/diagnosis', { deviceId, description: description.trim() }),
    onSuccess: async (d) => {
      await refreshAfterChange();
      router.replace(routes.diagnosisSession(d.id));
    },
  });

  if (consents.isPending || devices.isPending) return <ScreenState />;
  if (consents.error || devices.error) return <ScreenState error={consents.error ?? devices.error} onRetry={() => (consents.refetch(), devices.refetch())} />;

  const ai = consents.data.find((c) => c.kind === 'ai_processing');
  const hasConsent = !!ai?.granted;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}>
        <IconTile size={44}>
          <IconSpark size={24} />
        </IconTile>
        <Txt tone="secondary" style={{ flex: 1 }}>
          Descrivi il problema e rispondi a tre domande. Ti diciamo le cause più probabili e quanto costa la riparazione secondo il nostro listino.
        </Txt>
      </View>

      {!hasConsent ? (
        <Card style={{ gap: space.m }}>
          <Txt variant="h3">Prima serve il tuo consenso</Txt>
          <Txt tone="secondary">{ai?.description ?? 'La descrizione del problema viene analizzata da un modello AI tramite i nostri server.'}</Txt>
          <Txt variant="small" tone="tertiary">
            Puoi revocarlo quando vuoi in Profilo → Privacy e consensi. Senza consenso puoi sempre scrivere al negozio.
          </Txt>
          {grant.error ? <Txt tone="alert">{errorMessage(grant.error)}</Txt> : null}
          <Button label="Acconsento e continuo" busy={grant.isPending} onPress={() => grant.mutate()} />
          <Button label="Scrivi al negozio" variant="secondary" onPress={() => router.replace('/assistenza/nuovo')} />
        </Card>
      ) : devices.data.length === 0 ? (
        <Empty text="Aggiungi prima il dispositivo da controllare." action={{ label: 'Aggiungi un dispositivo', onPress: () => router.push('/dispositivi/nuovo') }} />
      ) : (
        <>
          <Choices
            label="Dispositivo"
            options={devices.data.map((d) => ({ value: d.id, label: d.nickname ?? d.model }))}
            value={deviceId}
            onChange={setDeviceId}
          />
          <Field
            label="Che cosa succede?"
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={1000}
            placeholder="Per esempio: da ieri si spegne da solo al 30%"
            hint="Non scrivere codici di sblocco, password o dati della carta."
          />
          {start.error ? <Txt tone="alert">{errorMessage(start.error)}</Txt> : null}
          <Button label="Inizia la diagnosi" busy={start.isPending} disabled={!deviceId || description.trim().length < 5} onPress={() => start.mutate()} />
        </>
      )}

      {history.isPending ? <Loading /> : history.data?.length ? (
        <Section title="Diagnosi precedenti">
          <Group>
            {history.data.map((d) => (
              <ListRow
                key={d.id}
                title={d.problemLabel ?? 'Diagnosi'}
                subtitle={`${d.device.model}: ${d.description}`}
                meta={formatRelative(d.createdAt)}
                right={d.status === 'questions' ? <Pill label="Da finire" /> : d.status === 'handoff' ? <Pill label="Con un tecnico" kind="success" /> : null}
                onPress={() => router.push(routes.diagnosisSession(d.id))}
              />
            ))}
          </Group>
        </Section>
      ) : null}
    </Screen>
  );
}
