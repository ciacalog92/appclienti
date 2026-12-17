import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { formatDate, formatEuro, routes, type RepairDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../../lib/api';
import { useRepair } from '../../../../lib/data';
import { confirm } from '../../../../lib/dialog';
import { refreshAfterChange } from '../../../../lib/query';
import { palette, space } from '../../../../theme/tokens';
import { Button, Card, Empty, Field, Pill, ReceiptRule, Screen, ScreenState, Slip, SlipRow, Txt } from '../../../../ui';

export default function Preventivo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRepair(id);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  const decide = useMutation({
    mutationFn: (input: { decision: 'approve' | 'reject'; reason?: string }) =>
      post<RepairDTO>(`/repairs/${id}/quote/decision`, { quoteVersion: q.data?.quote?.version, ...input }),
    onSuccess: () => refreshAfterChange(),
  });

  if (!q.data) return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;
  const quote = r.quote;
  if (!quote)
    return (
      <Screen>
        <Empty text="Il preventivo non è ancora pronto. Ti mandiamo una notifica appena il tecnico lo prepara." />
      </Screen>
    );

  const approved = quote.status === 'approved';
  const approval = quote.status === 'pending' ? quote.approval : null;
  // Con una richiesta al responsabile in corso, o già respinta, resta solo il rifiuto.
  const canApprove = !approval || approval.status === 'approved' || approval.status === 'cancelled';
  const footer = quote.canDecide ? (
    rejecting ? (
      <>
        <Field label="Motivo (facoltativo)" value={reason} onChangeText={setReason} multiline />
        <Button label="Conferma il rifiuto" variant="danger" busy={decide.isPending} onPress={() => decide.mutate({ decision: 'reject', reason: reason.trim() || undefined })} />
        <Button label="Torna indietro" variant="quiet" onPress={() => setRejecting(false)} />
      </>
    ) : !canApprove ? (
      <Button label="Rifiuta il preventivo" variant="secondary" onPress={() => setRejecting(true)} />
    ) : (
      <>
        <Button
          label={`Approva e procedi, ${formatEuro(quote.totalCents)}`}
          busy={decide.isPending}
          onPress={async () => {
            const ok = await confirm(
              'Approvare il preventivo?',
              `Il tecnico procede con la riparazione per ${formatEuro(quote.totalCents)}, IVA inclusa.`,
              'Approva',
            );
            if (ok) decide.mutate({ decision: 'approve' });
          }}
        />
        <Button label="Rifiuta il preventivo" variant="secondary" onPress={() => setRejecting(true)} />
      </>
    )
  ) : approved && r.canPayInApp && r.amountDueCents > 0 ? (
    <>
      <Button label={`Paga ora ${formatEuro(r.amountDueCents)}`} onPress={() => router.push({ pathname: '/pagamento', params: { purpose: 'repair', ref: r.id } })} />
      <Button label="Pagherò al ritiro" variant="quiet" onPress={() => router.replace(routes.repair(r.id))} />
    </>
  ) : null;

  return (
    <Screen footer={footer}>
      <View style={{ gap: space.s }}>
        <Txt serif variant="h1">
          {r.device.model}
        </Txt>
        <Txt tone="secondary">
          Pratica {r.code}, versione {quote.version} del preventivo
        </Txt>
        <Pill label={quote.statusLabel} kind={quote.canDecide ? 'action' : approved ? 'success' : 'neutral'} />
      </View>

      {approval && approval.status !== 'cancelled' ? (
        <Card accessibilityRole="summary" style={{ gap: space.xs }}>
          <Txt weight="600">{approval.status === 'pending' ? 'In attesa del responsabile' : approval.status === 'rejected' ? 'Il responsabile non ha approvato' : 'Approvato dal responsabile'}</Txt>
          <Txt tone="secondary" variant="small">
            {approval.status === 'pending'
              ? `${approval.reasonLabel}: abbiamo chiesto l’ok al titolare del gruppo. Ti avvisiamo appena risponde.`
              : approval.status === 'rejected'
                ? 'Puoi rifiutare il preventivo o parlarne con il titolare del gruppo.'
                : 'Il tecnico procede con la riparazione.'}
          </Txt>
          {approval.note ? <Txt variant="small">Nota: {approval.note}</Txt> : null}
        </Card>
      ) : null}

      <Slip accessibilityLabel="Dettaglio del preventivo">
        {quote.lines.map((l, i) => (
          <View key={i} style={{ gap: space.xs, paddingVertical: space.xs }}>
            <SlipRow
              label={l.qty > 1 ? `${l.description} (${l.qty} × ${formatEuro(l.unitPriceCents)})` : l.description}
              hint={l.partTierLabel ? `Ricambio ${l.partTierLabel}. ${l.partTierDescription ?? ''}`.trim() : l.kind === 'labor' ? 'Manodopera' : null}
              value={formatEuro(l.totalCents)}
              valueTone={l.kind === 'discount' ? 'inkSuccess' : 'ink'}
            />
            {l.isDowngrade && l.downgradeNote ? (
              <View accessible accessibilityRole="alert" style={{ borderLeftWidth: 3, borderLeftColor: palette.siena, paddingLeft: space.m }}>
                <Txt tone="inkAlert" weight="600">
                  Attenzione: qualità inferiore all’originale
                </Txt>
                <Txt tone="inkAlert" variant="small">
                  {l.downgradeNote}
                </Txt>
              </View>
            ) : null}
          </View>
        ))}
        <ReceiptRule />
        <SlipRow label="Totale" hint={quote.vatIncluded ? 'IVA inclusa' : 'IVA esclusa'} value={formatEuro(quote.totalCents)} strong />
        <Txt tone="inkMuted" variant="small" style={{ marginTop: space.s }}>
          Valido fino al {formatDate(quote.validUntil)}.
          {quote.decidedAt ? ` Risposta data il ${formatDate(quote.decidedAt)}.` : ''}
        </Txt>
      </Slip>

      {quote.notes ? (
        <View style={{ gap: space.xs }}>
          <Txt weight="600">Note del tecnico</Txt>
          <Txt tone="secondary">{quote.notes}</Txt>
        </View>
      ) : null}

      <Txt variant="small" tone="tertiary">
        Se rifiuti, non facciamo nessun intervento e puoi passare a ritirare il dispositivo.
      </Txt>
      {decide.error ? <Txt tone="alert">{errorMessage(decide.error)}</Txt> : null}
      {decide.isSuccess && approved ? <Txt tone="success">Preventivo approvato. Ti avvisiamo quando è pronta.</Txt> : null}
    </Screen>
  );
}
