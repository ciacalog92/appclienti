import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { formatDate, formatDateTime, formatEuro, routes, type RepairDTO } from '@bottega/shared';
import { del, errorMessage, put } from '../../../../lib/api';
import { useFeatures, useRepair } from '../../../../lib/data';
import { refreshAfterChange } from '../../../../lib/query';
import { palette, space } from '../../../../theme/tokens';
import {
  Button,
  DocumentList,
  Field,
  Group, ListRow,
  Pill,
  Card,
  ReceiptRule,
  RepairTimeline,
  Screen,
  ScreenState,
  Section,
  Slip,
  SlipRow,
  Txt,
} from '../../../../ui';

export default function Riparazione() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRepair(id);
  const features = useFeatures();
  if (!q.data) return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;

  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <View style={{ gap: space.s }}>
        <Txt variant="small" tone="tertiary" tabular>
          Pratica {r.code}
        </Txt>
        <Txt serif variant="h1">
          {r.device.model}
        </Txt>
        <Txt tone="secondary">{r.problemSummary}</Txt>
        <Pill label={r.needsAction ? 'Serve una tua risposta' : r.statusLabel} kind={r.needsAction ? 'action' : r.status === 'ready' ? 'success' : 'neutral'} />
        <Txt variant="lead">{r.statusDescription}</Txt>
        {r.estimatedReadyAt && !r.completedAt ? (
          <Txt tone="secondary">Pronta indicativamente {formatDateTime(r.estimatedReadyAt)}</Txt>
        ) : null}
        {r.technicianName ? <Txt tone="secondary">Tecnico: {r.technicianName}</Txt> : null}
      </View>

      {r.quote?.canDecide ? (
        <Button label="Leggi e rispondi al preventivo" onPress={() => router.push(routes.repairQuote(r.id))} />
      ) : null}

      <Pickup repair={r} />

      {r.amountDueCents > 0 ? (
        <Section title="Da pagare">
          <Slip>
            <SlipRow label="Importo" value={formatEuro(r.amountDueCents)} strong />
            <Txt tone="inkMuted" variant="small">
              {r.canPayInApp ? 'Puoi pagare ora nell’app oppure in negozio al ritiro.' : 'Si paga in negozio al ritiro.'}
            </Txt>
            {r.canPayInApp ? (
              <View style={{ marginTop: space.m }}>
                <Button label="Paga ora" variant="ink" onPress={() => router.push({ pathname: '/pagamento', params: { purpose: 'repair', ref: r.id } })} />
              </View>
            ) : null}
          </Slip>
        </Section>
      ) : null}

      <Section title="Avanzamento">
        <Card>
          <RepairTimeline repair={r} />
        </Card>
      </Section>

      {r.quote && !r.quote.canDecide ? (
        <Section title="Preventivo">
          <Group>
            <ListRow
              title={`Versione ${r.quote.version}: ${r.quote.statusLabel.toLowerCase()}`}
              subtitle={`Totale ${formatEuro(r.quote.totalCents)}`}
              onPress={() => router.push(routes.repairQuote(r.id))}
              last
            />
          </Group>
        </Section>
      ) : null}

      {r.payments.length ? (
        <Section title="Pagamenti">
          <Slip>
            {r.payments.map((p, i) => (
              <View key={p.id}>
                {i > 0 ? <ReceiptRule /> : null}
                <SlipRow
                  label={p.statusLabel}
                  hint={`${formatDate(p.createdAt)}${p.provider === 'in_store' ? ', in negozio' : p.provider === 'demo' ? ', simulato (demo)' : ''}`}
                  value={formatEuro(p.amountCents)}
                  valueTone={p.status === 'succeeded' ? 'inkSuccess' : p.status === 'failed' ? 'inkAlert' : 'ink'}
                />
              </View>
            ))}
          </Slip>
        </Section>
      ) : null}

      {r.documents.length ? (
        <Section title="Ricevute e garanzia">
          <DocumentList documents={r.documents} />
        </Section>
      ) : null}

      {features.supportChat ? (
        <Button
          label="Scrivi al negozio su questa riparazione"
          variant="secondary"
          onPress={() => router.push({ pathname: '/assistenza/nuovo', params: { repairId: r.id, deviceId: r.device.id } })}
        />
      ) : null}
    </Screen>
  );
}

/** Codice di ritiro (QR) e delega a un'altra persona. */
function Pickup({ repair: r }: { repair: RepairDTO }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);
  const setDelegate = useMutation({
    mutationFn: (value: string | null) => (value ? put<RepairDTO>(`/repairs/${r.id}/delegate`, { name: value }) : del<RepairDTO>(`/repairs/${r.id}/delegate`)),
    onSuccess: () => {
      setEditing(false);
      return refreshAfterChange();
    },
  });
  if (!r.pickup.available) return null;
  if (!r.pickup.code) {
    return (
      <Section title="Ritiro">
        <Slip>
          <Txt tone="ink">Per il ritiro porta con te la ricevuta che ti abbiamo dato in negozio.</Txt>
        </Slip>
      </Section>
    );
  }

  return (
    <Section title="Ritiro">
      <Slip style={{ alignItems: 'center', gap: space.m }}>
        <Txt tone="inkMuted" align="center">
          Mostra questo codice al banco.
        </Txt>
        {r.pickup.qrPayload ? (
          <View accessible accessibilityLabel={`Codice QR di ritiro. Codice ${r.pickup.code.split('').join(' ')}`} style={{ padding: space.s, backgroundColor: palette.carta }}>
            <QRCode value={r.pickup.qrPayload} size={180} color={palette.inchiostro} backgroundColor={palette.carta} />
          </View>
        ) : null}
        <Txt tone="ink" variant="h2" tabular style={{ letterSpacing: 4 }} accessible={false}>
          {r.pickup.code}
        </Txt>
        {r.pickup.delegateName ? (
          <Txt tone="inkMuted" align="center">
            Può ritirare anche {r.pickup.delegateName}, con un documento d’identità.
          </Txt>
        ) : null}
      </Slip>
      {editing ? (
        <View style={{ gap: space.m }}>
          <Field label="Nome e cognome della persona delegata" value={name} onChangeText={setName} autoComplete="name" />
          <Button label="Conferma la delega" busy={setDelegate.isPending} disabled={!name.trim()} onPress={() => setDelegate.mutate(name.trim())} />
          <Button label="Annulla" variant="quiet" onPress={() => setEditing(false)} />
        </View>
      ) : r.pickup.delegateName ? (
        <Button label="Revoca la delega" variant="danger" busy={setDelegate.isPending} onPress={() => setDelegate.mutate(null)} />
      ) : (
        <Button label="Delega un’altra persona" variant="secondary" onPress={() => setEditing(true)} />
      )}
      {setDelegate.error ? <Txt tone="alert">{errorMessage(setDelegate.error)}</Txt> : null}
    </Section>
  );
}
