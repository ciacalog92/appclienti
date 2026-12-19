import { useMutation } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { PAYMENT_PURPOSES, formatEuro, type PaymentDTO, type PaymentIntentDTO, type PaymentPurpose } from '@bottega/shared';
import { errorMessage, post } from '../../lib/api';
import { usePayment } from '../../lib/data';
import { openDocument } from '../../lib/documents';
import { refreshAfterChange } from '../../lib/query';
import { space } from '../../theme/tokens';
import { Button, ErrorNote, Loading, Pill, ReceiptRule, Screen, Slip, SlipRow, Txt } from '../../ui';

/**
 * Pagamento. L'importo lo decide il server. In modalità demo nessun addebito:
 * il cliente simula l'esito. Con Stripe (dopo l'approvazione) qui si apre il
 * PaymentSheet con carta, Apple Pay e Google Pay: nessun dato carta passa da
 * questa app o dal nostro server.
 */
export default function Pagamento() {
  const params = useLocalSearchParams<{ purpose?: string; ref?: string; paymentId?: string }>();
  const purpose = PAYMENT_PURPOSES.includes(params.purpose as PaymentPurpose) ? (params.purpose as PaymentPurpose) : null;
  const idempotencyKey = useRef(Crypto.randomUUID()).current;
  const [intent, setIntent] = useState<PaymentIntentDTO | null>(null);
  const [paymentId, setPaymentId] = useState<string | null>(params.paymentId ?? null);
  const [polling, setPolling] = useState(false);

  const create = useMutation({
    mutationFn: () => post<PaymentIntentDTO>('/payments/intents', { purpose, referenceId: params.ref, idempotencyKey }),
    onSuccess: (i) => {
      setIntent(i);
      setPaymentId(i.paymentId);
    },
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current || paymentId || !purpose || !params.ref) return;
    started.current = true;
    create.mutate();
  }, [create, paymentId, purpose, params.ref]);

  const payment = usePayment(paymentId, polling);
  const p: PaymentDTO | undefined = payment.data;
  useEffect(() => {
    if (p && p.status !== 'processing' && p.status !== 'requires_confirmation') {
      setPolling(false);
      refreshAfterChange();
    }
  }, [p]);

  const simulate = useMutation({
    mutationFn: (outcome: 'success' | 'failure') => post<PaymentDTO>(`/payments/${paymentId}/demo-confirm`, { outcome }),
    onSuccess: () => {
      setPolling(true);
      return payment.refetch();
    },
  });

  if (create.error) return <Screen><ErrorNote error={create.error} onRetry={() => create.mutate()} /></Screen>;
  if (!p) return <Screen>{payment.error ? <ErrorNote error={payment.error} onRetry={() => payment.refetch()} /> : <Loading label="Preparazione del pagamento" />}</Screen>;

  const demo = p.provider === 'demo';
  const done = p.status === 'succeeded';
  const open = p.status === 'requires_confirmation' || p.status === 'failed';

  return (
    <Screen
      footer={
        done ? (
          <>
            {p.receiptDocumentId ? <Button label="Apri la ricevuta" onPress={() => openDocument(p.receiptDocumentId!)} /> : null}
            <Button label="Fatto" variant="secondary" onPress={() => router.back()} />
          </>
        ) : open && demo ? (
          <>
            <Button label="Simula pagamento riuscito" busy={simulate.isPending} onPress={() => simulate.mutate('success')} />
            <Button label="Simula pagamento non riuscito" variant="secondary" disabled={simulate.isPending} onPress={() => simulate.mutate('failure')} />
          </>
        ) : undefined
      }
    >
      <Slip>
        <SlipRow label={intent?.description ?? (p.purpose === 'subscription' ? 'Piano di assistenza' : 'Riparazione')} value={formatEuro(p.amountCents)} />
        <ReceiptRule />
        <SlipRow label="Totale" hint="IVA inclusa" value={formatEuro(p.amountCents)} strong />
      </Slip>

      <View style={{ gap: space.s }} accessibilityLiveRegion="polite">
        <Pill label={p.statusLabel} kind={done ? 'success' : p.status === 'failed' ? 'action' : 'neutral'} />
        {done ? <Txt variant="lead">Pagamento ricevuto. La ricevuta è nei tuoi documenti.</Txt> : null}
        {p.status === 'failed' ? <Txt tone="alert">Il pagamento non è andato a buon fine. Nessun importo è stato addebitato. Puoi riprovare o pagare in negozio.</Txt> : null}
        {p.status === 'processing' ? <Loading label="Pagamento in elaborazione" /> : null}
      </View>

      {demo && !done ? (
        <Slip style={{ gap: space.s }}>
          <Txt tone="ink" weight="600">
            Pagamento dimostrativo
          </Txt>
          <Txt tone="inkMuted">
            I pagamenti reali non sono ancora attivi: non viene addebitato nulla e non serve nessuna carta. Scegli l’esito da simulare.
          </Txt>
        </Slip>
      ) : null}
      {!demo && open ? (
        <Txt tone="secondary">Il pagamento con carta, Apple Pay e Google Pay sarà disponibile dopo l’attivazione di Stripe. Intanto puoi pagare in negozio.</Txt>
      ) : null}
      {simulate.error ? <Txt tone="alert">{errorMessage(simulate.error)}</Txt> : null}
    </Screen>
  );
}
