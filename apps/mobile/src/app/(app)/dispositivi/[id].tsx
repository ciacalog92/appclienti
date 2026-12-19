import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { formatDate, formatEuro, formatShortDate, routes, type DeviceDTO } from '@bottega/shared';
import { del, errorMessage, patch } from '../../../lib/api';
import { useDevice, useFeatures } from '../../../lib/data';
import { confirm, notify } from '../../../lib/dialog';
import { refreshAfterChange } from '../../../lib/query';
import { palette, space } from '../../../theme/tokens';
import { Button, DocumentList, Empty, Field, Group, ListRow, Pill, Screen, ScreenState, Section, Slip, SlipRow, Tessera, Txt } from '../../../ui';

export default function Passaporto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useDevice(id);
  const features = useFeatures();
  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState('');

  const update = useMutation({
    mutationFn: (body: { nickname?: string | null; isPrimary?: boolean }) => patch<DeviceDTO>(`/devices/${id}`, body),
    onSuccess: () => {
      setEditing(false);
      return refreshAfterChange();
    },
  });
  const remove = useMutation({
    mutationFn: () => del(`/devices/${id}`),
    onSuccess: async () => {
      await refreshAfterChange();
      router.back();
    },
    onError: (e) => notify('Non è stato possibile rimuoverlo', errorMessage(e)),
  });

  if (!q.data) return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;

  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Tessera device={d} />

      <View style={{ gap: space.m }}>
        {d.activeRepairId ? (
          <Button label="Segui la riparazione in corso" onPress={() => router.push(routes.repair(d.activeRepairId!))} />
        ) : features.bookings ? (
          <Button label="Prenota una riparazione" onPress={() => router.push({ pathname: '/prenota', params: { deviceId: d.id } })} />
        ) : null}
      </View>

      <Section title="Garanzie">
        {d.warranties.length ? (
          <Group>
            {d.warranties.map((w, i) => (
              <ListRow
                key={`${w.kind}-${i}`}
                title={w.label}
                subtitle={w.active ? `Valida fino al ${formatDate(w.until)}` : `Scaduta il ${formatDate(w.until)}`}
                right={w.active ? <Pill label={w.daysLeft <= 30 ? `${w.daysLeft} giorni` : 'Attiva'} kind={w.daysLeft <= 30 ? 'action' : 'success'} /> : null}
                last={i === d.warranties.length - 1}
              />
            ))}
          </Group>
        ) : (
          <Txt tone="secondary">Inserisci la data di acquisto per calcolare la garanzia.</Txt>
        )}
      </Section>

      <Section title="Batteria">
        {d.batteryHistory.length ? (
          <View accessibilityRole="list" style={{ gap: space.s }}>
            {d.batteryHistory.map((b) => (
              <View
                key={b.measuredAt}
                accessible
                accessibilityLabel={`${formatDate(b.measuredAt)}: salute ${b.healthPct} per cento${b.cycleCount ? `, ${b.cycleCount} cicli` : ''}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}
              >
                <Txt variant="small" tone="tertiary" tabular style={{ width: 64 }}>
                  {formatShortDate(b.measuredAt)}
                </Txt>
                <View style={{ flex: 1, height: 10, backgroundColor: palette.neroRialzato, borderRadius: 2 }}>
                  <View
                    style={{
                      width: `${Math.max(0, Math.min(100, b.healthPct))}%`,
                      height: 10,
                      borderRadius: 2,
                      backgroundColor: b.healthPct < 80 ? palette.sienaSulNero : palette.oro,
                    }}
                  />
                </View>
                <Txt weight="600" tabular style={{ width: 48, textAlign: 'right' }}>
                  {b.healthPct}%
                </Txt>
              </View>
            ))}
            <Txt variant="small" tone="tertiary">
              Sotto l’80% la batteria dura sensibilmente meno: valuta la sostituzione.
            </Txt>
          </View>
        ) : (
          <Txt tone="secondary">Nessuna misura ancora. La registriamo noi a ogni passaggio in negozio.</Txt>
        )}
      </Section>

      <Section title="Riparazioni">
        {d.repairs.length ? (
          <Group>
            {d.repairs.map((r, i) => (
              <ListRow
                key={r.id}
                title={r.problemSummary}
                subtitle={`${r.statusLabel}, ${formatDate(r.completedAt ?? r.intakeAt)}`}
                meta={`Pratica ${r.code}`}
                onPress={() => router.push(routes.repair(r.id))}
                last={i === d.repairs.length - 1}
              />
            ))}
          </Group>
        ) : (
          <Empty text="Nessuna riparazione registrata per questo dispositivo." />
        )}
        {d.totalSpentCents > 0 ? (
          <Slip>
            <SlipRow label="Speso in riparazioni" value={formatEuro(d.totalSpentCents)} strong />
          </Slip>
        ) : null}
      </Section>

      <Section title="Documenti">
        {d.documents.length ? <DocumentList documents={d.documents} /> : <Txt tone="secondary">Ricevute e garanzie compariranno qui.</Txt>}
      </Section>

      <Section title="Gestisci">
        {editing ? (
          <View style={{ gap: space.m }}>
            <Field label="Nome del dispositivo" value={nickname} onChangeText={setNickname} placeholder={d.model} />
            <Button label="Salva" busy={update.isPending} onPress={() => update.mutate({ nickname: nickname.trim() || null })} />
            <Button label="Annulla" variant="quiet" onPress={() => setEditing(false)} />
          </View>
        ) : null}
        <Group footer={update.error ? <Txt tone="alert">{errorMessage(update.error)}</Txt> : undefined}>
          {!editing ? (
            <ListRow
              title="Rinomina"
              onPress={() => {
                setNickname(d.nickname ?? '');
                setEditing(true);
              }}
            />
          ) : null}
          {!d.isPrimary ? <ListRow title="Imposta come principale" onPress={() => update.mutate({ isPrimary: true })} /> : null}
          <ListRow
            title="Rimuovi dal mio account"
            destructive
            onPress={async () => {
              if (await confirm('Rimuovere il dispositivo?', 'Lo storico delle riparazioni resta nei documenti fiscali del negozio.', 'Rimuovi', true)) remove.mutate();
            }}
          />
        </Group>
      </Section>
    </Screen>
  );
}
