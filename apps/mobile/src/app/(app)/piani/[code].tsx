import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';
import { BILLING_INTERVALS, BILLING_INTERVAL_LABELS, formatEuro, type BillingInterval, type PaymentIntentDTO, type SubscriptionDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { useDevices, useFeatures, useMeta, usePlans } from '../../../lib/data';
import { refreshAfterChange } from '../../../lib/query';
import { Button, Checkbox, Choices, Empty, ErrorNote, Loading, PlanCard, Screen, Step, Txt } from '../../../ui';

export default function Piano() {
  const params = useLocalSearchParams<{ code: string; interval?: string }>();
  const plans = usePlans();
  const devices = useDevices();
  const meta = useMeta();
  const features = useFeatures();
  const [interval, setBilling] = useState<BillingInterval>(params.interval === 'year' ? 'year' : 'month');
  const [selected, setSelected] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [notInsurance, setNotInsurance] = useState(false);

  const subscribe = useMutation({
    mutationFn: () =>
      post<{ subscription: SubscriptionDTO; payment: PaymentIntentDTO }>('/subscriptions', {
        planCode: params.code,
        interval,
        deviceIds: selected,
        acceptedTermsVersion: meta.data?.termsVersion,
      }),
    onSuccess: async (r) => {
      await refreshAfterChange();
      router.replace({ pathname: '/pagamento', params: { paymentId: r.payment.paymentId } });
    },
  });

  if (plans.isPending || devices.isPending) return <Screen><Loading /></Screen>;
  if (plans.error) return <Screen><ErrorNote error={plans.error} onRetry={() => plans.refetch()} /></Screen>;
  const plan = plans.data?.find((p) => p.code === params.code);
  if (!plan) return <Screen><Empty text="Questo piano non è più disponibile." /></Screen>;

  const max = plan.isAddon ? 1 : plan.maxDevices;
  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= max ? (max === 1 ? [id] : cur) : [...cur, id]));
  const price = interval === 'month' ? plan.monthlyCents : plan.yearlyCents;
  const canBuy = selected.length > 0 && accepted && notInsurance && !!meta.data;

  if (!features.payments) {
    return (
      <Screen
        footer={
          meta.data ? (
            <Button label={`Chiama ${meta.data.supportPhone}`} onPress={() => Linking.openURL(`tel:${meta.data!.supportPhone.replace(/\s/g, '')}`)} />
          ) : undefined
        }
      >
        <PlanCard plan={plan} interval={interval} />
        <Txt>Per ora il piano si attiva in negozio: portaci i dispositivi da proteggere e ti aiutiamo a scegliere.</Txt>
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button
          label={`Attiva e paga ${formatEuro(price)}`}
          disabled={!canBuy}
          busy={subscribe.isPending}
          hint="Apre il pagamento"
          onPress={() => subscribe.mutate()}
        />
      }
    >
      <PlanCard plan={plan} interval={interval} />

      <Step n={1} title="Come vuoi pagare" done>
        <Choices
          label="Pagamento"
          options={BILLING_INTERVALS.map((i) => ({ value: i, label: BILLING_INTERVAL_LABELS[i], detail: formatEuro(i === 'month' ? plan.monthlyCents : plan.yearlyCents) }))}
          value={interval}
          onChange={setBilling}
        />
      </Step>

      <Step n={2} title={max === 1 ? 'Quale dispositivo copre' : `Quali dispositivi copre (fino a ${max})`} done={selected.length > 0}>
        {devices.data?.length ? (
          devices.data.map((d) => (
            <Checkbox
              key={d.id}
              checked={selected.includes(d.id)}
              onChange={() => toggle(d.id)}
              label={d.nickname ? `${d.model}, ${d.nickname}` : d.model}
              detail={d.coveredBy ? `Già coperto da ${d.coveredBy.planName}` : undefined}
            />
          ))
        ) : (
          <Empty text="Aggiungi prima un dispositivo." action={{ label: 'Aggiungi un dispositivo', onPress: () => router.push('/dispositivi/nuovo') }} />
        )}
      </Step>

      <Step n={3} title="Contratto" done={accepted && notInsurance}>
        <Checkbox
          checked={notInsurance}
          onChange={setNotInsurance}
          label="Ho capito che il piano è un servizio di assistenza del negozio e non un’assicurazione"
          detail="Non copre danni accidentali, furto o smarrimento: queste coperture le offre solo un partner assicurativo autorizzato, con un contratto separato."
        />
        <Checkbox
          checked={accepted}
          onChange={setAccepted}
          label="Accetto le condizioni del piano di assistenza"
          detail={meta.data ? `Versione ${meta.data.termsVersion}: rinnovo, disdetta, recesso e limiti dei benefici.` : undefined}
        />
      </Step>

      {subscribe.error ? <Txt tone="alert">{errorMessage(subscribe.error)}</Txt> : null}
    </Screen>
  );
}
