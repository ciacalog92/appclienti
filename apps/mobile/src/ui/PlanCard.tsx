import { View } from 'react-native';
import { formatEuro, type BillingInterval, type PlanDTO } from '@bottega/shared';
import { palette, space } from '../theme/tokens';
import { IconCheck } from './Icons';
import { Slip } from './Slip';
import { Txt } from './Txt';

/** Scheda di un piano. Prezzi e benefici arrivano tutti dal backend. */
export function PlanCard({ plan, interval, children }: { plan: PlanDTO; interval: BillingInterval; children?: React.ReactNode }) {
  const price = interval === 'month' ? plan.monthlyCents : plan.yearlyCents;
  const saving = plan.monthlyCents * 12 - plan.yearlyCents;
  return (
    <Slip style={{ gap: space.m }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.m }}>
        <View style={{ flexGrow: 1, flexBasis: 148, gap: 2 }}>
          <Txt variant="h2" tone="ink">
            {plan.name}
          </Txt>
          <Txt tone="inkMuted">{plan.tagline}</Txt>
        </View>
        <View style={{ alignItems: 'flex-end' }} accessible accessibilityLabel={`${formatEuro(price)} ${interval === 'month' ? 'al mese' : 'all’anno'}`}>
          <Txt variant="h2" tone="inkGold" weight="700" tabular>
            {formatEuro(price)}
          </Txt>
          <Txt variant="small" tone="inkMuted">
            {interval === 'month' ? 'al mese' : 'all’anno'}
          </Txt>
        </View>
      </View>
      {interval === 'year' && saving > 0 ? (
        <Txt variant="small" tone="inkSuccess" weight="600">
          Rispetto al mensile risparmi {formatEuro(saving)} all’anno.
        </Txt>
      ) : null}
      <Txt variant="small" tone="inkMuted">
        {plan.isAddon ? 'Si aggiunge a un piano attivo, per un dispositivo in più.' : plan.maxDevices === 1 ? 'Per 1 dispositivo.' : `Fino a ${plan.maxDevices} dispositivi.`}
      </Txt>
      <View style={{ gap: space.s }} accessibilityRole="list">
        {plan.benefits.map((b) => (
          <View key={b.code} style={{ flexDirection: 'row', gap: space.m }}>
            <View style={{ marginTop: 2 }}>
              <IconCheck size={18} color={palette.oroBrunito} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt tone="ink" weight="500">
                {b.label}
              </Txt>
              <Txt tone="inkMuted" variant="small">
                {[b.detail, b.perYear ? `${b.perYear} all’anno` : null, b.capCents ? `fino a ${formatEuro(b.capCents)}` : null].filter(Boolean).join('. ')}
              </Txt>
            </View>
          </View>
        ))}
      </View>
      <Txt variant="small" tone="inkMuted" style={{ fontStyle: 'italic' }}>
        {plan.legalNote}
      </Txt>
      {children}
    </Slip>
  );
}
