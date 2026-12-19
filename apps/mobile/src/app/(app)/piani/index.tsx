import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { BILLING_INTERVALS, BILLING_INTERVAL_LABELS, formatDate, formatEuro, type BillingInterval, type PlanDTO, type SubscriptionDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { usePlans, useSubscriptions } from '../../../lib/data';
import { confirm, notify } from '../../../lib/dialog';
import { refreshAfterChange } from '../../../lib/query';
import { palette, radius, space } from '../../../theme/tokens';
import { Button, Card, Choices, ErrorNote, IconChevron, IconShield, IconTile, Loading, Screen, Section, Slip, SlipRow, Txt } from '../../../ui';

export default function Piani() {
  const plans = usePlans();
  const subs = useSubscriptions();
  const [interval, setBilling] = useState<BillingInterval>('month');
  const current = (subs.data ?? []).filter((s) => s.status !== 'cancelled');

  return (
    <Screen onRefresh={() => Promise.all([plans.refetch(), subs.refetch()])} refreshing={plans.isRefetching}>
      {current.length ? (
        <Section title="I tuoi piani">
          {current.map((s) => (
            <MySubscription key={s.id} sub={s} />
          ))}
        </Section>
      ) : null}

      <Section title="Piani di assistenza Bottega Tech">
        <Txt tone="secondary">
          Servizi del negozio a canone, con i benefici elencati in ogni piano. Non è un’assicurazione.
        </Txt>
        <Choices
          label="Pagamento"
          options={BILLING_INTERVALS.map((i) => ({ value: i, label: BILLING_INTERVAL_LABELS[i] }))}
          value={interval}
          onChange={setBilling}
        />
        {plans.isPending ? <Loading /> : null}
        {plans.error ? <ErrorNote error={plans.error} onRetry={() => plans.refetch()} /> : null}
        {plans.data?.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -space.l }}
            contentContainerStyle={{ paddingHorizontal: space.l, gap: space.m }}
          >
            {plans.data.map((p) => (
              <PlanTile key={p.code} plan={p} interval={interval} />
            ))}
          </ScrollView>
        ) : null}
        <Txt variant="small" tone="tertiary">
          Tocca un piano per vedere tutti i vantaggi e le condizioni.
        </Txt>
      </Section>

      <Insurance />
    </Screen>
  );
}

/** Scheda compatta di un piano, come quelle dei dispositivi: al tocco apre i dettagli. */
function PlanTile({ plan, interval }: { plan: PlanDTO; interval: BillingInterval }) {
  const price = interval === 'month' ? plan.monthlyCents : plan.yearlyCents;
  const per = interval === 'month' ? 'al mese' : 'all’anno';
  const n = plan.benefits.length;
  return (
    <Card
      onPress={() => router.push({ pathname: '/piani/[code]', params: { code: plan.code, interval } })}
      accessibilityLabel={`${plan.name}, ${formatEuro(price)} ${per}, ${n} vantaggi`}
      accessibilityHint="Apre i dettagli del piano"
      style={{ width: 176, minHeight: 196, gap: space.s }}
    >
      <IconTile size={44}>
        <IconShield size={24} />
      </IconTile>
      <Txt variant="h3" numberOfLines={1}>
        {plan.name}
      </Txt>
      <Txt weight="600" tabular>
        {formatEuro(price)}{' '}
        <Txt variant="small" tone="secondary">
          {per}
        </Txt>
      </Txt>
      <Txt variant="small" tone="secondary" numberOfLines={2} style={{ flex: 1 }}>
        {plan.tagline}
      </Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Txt variant="small" tone="gold" weight="600">
          {n === 1 ? '1 vantaggio' : `${n} vantaggi`}
        </Txt>
        <IconChevron color={palette.oro} />
      </View>
    </Card>
  );
}

function MySubscription({ sub }: { sub: SubscriptionDTO }) {
  const cancel = useMutation({
    mutationFn: () => post<{ subscription: SubscriptionDTO; message: string }>(`/subscriptions/${sub.id}/cancel`),
    onSuccess: async (r) => {
      notify('Piano', r.message);
      await refreshAfterChange();
    },
  });
  return (
    <Slip style={{ gap: space.s }}>
      <SlipRow
        label={sub.plan.name}
        hint={`${BILLING_INTERVAL_LABELS[sub.interval]}, ${sub.devices.map((d) => d.model).join(', ')}`}
        value={formatEuro(sub.priceCents)}
      />
      <Txt tone={sub.status === 'active' ? 'inkSuccess' : 'inkAlert'} weight="600">
        {sub.statusLabel}
        {sub.currentPeriodEnd ? `, ${sub.cancelAtPeriodEnd ? 'termina' : 'si rinnova'} il ${formatDate(sub.currentPeriodEnd)}` : ''}
      </Txt>
      {sub.benefitsUsage.map((b) => (
        <Txt key={b.code} tone="inkMuted" variant="small">
          {b.label}: {b.limit == null ? `usato ${b.used} volte` : `usati ${b.used} su ${b.limit}`}
          {b.expiresAt ? `, entro il ${formatDate(b.expiresAt)}` : ''}
        </Txt>
      ))}
      {sub.pendingPaymentId ? (
        <Button label="Completa il pagamento" variant="ink" onPress={() => router.push({ pathname: '/pagamento', params: { paymentId: sub.pendingPaymentId! } })} />
      ) : null}
      {!sub.cancelAtPeriodEnd ? (
        <Button
          label="Disdici il piano"
          variant="ink"
          busy={cancel.isPending}
          onPress={async () => {
            if (await confirm('Disdire il piano?', 'Ti mostriamo subito cosa succede a rinnovo e rimborsi, in base al contratto.', 'Disdici', true)) cancel.mutate();
          }}
        />
      ) : null}
      {cancel.error ? <Txt tone="inkAlert">{errorMessage(cancel.error)}</Txt> : null}
    </Slip>
  );
}

/**
 * Sezione separata e volutamente diversa: le coperture per danni accidentali,
 * furto e smarrimento le offre solo un'impresa o un intermediario assicurativo
 * autorizzato. Il negozio non vende polizze in proprio.
 */
function Insurance() {
  return (
    <View
      accessible
      accessibilityRole="summary"
      style={{ gap: space.m, padding: space.l, borderWidth: 1, borderColor: palette.filetto, borderStyle: 'dashed', borderRadius: radius.carta }}
    >
      <Txt variant="h3" weight="600">
        Assicurazione per danni, furto e smarrimento
      </Txt>
      <Txt tone="secondary">
        È un prodotto diverso dai piani di assistenza. Sarà offerto da un partner assicurativo autorizzato, con contratto, documento informativo (IPID),
        franchigia ed esclusioni del partner. Bottega Tech non vende polizze.
      </Txt>
      <Txt tone="tertiary">Non ancora disponibile.</Txt>
    </View>
  );
}
