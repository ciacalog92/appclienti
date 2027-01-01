import { View } from 'react-native';
import { DOWNGRADE_NOTE, formatDuration, formatEuro, formatEuroRange, type PriceEstimateDTO } from '@bottega/shared';
import { palette, space } from '../theme/tokens';
import { ReceiptRule, Slip, SlipRow } from './Slip';
import { Txt } from './Txt';

/** Stima dal listino del negozio: fascia di prezzo e livelli di ricambio. */
export function EstimateSlip({ estimate }: { estimate: PriceEstimateDTO }) {
  const range = formatEuroRange(estimate.minCents, estimate.maxCents);
  return (
    <Slip style={{ gap: space.xs }}>
      {estimate.available && estimate.options.length ? (
        <>
          {estimate.options.map((o, i) => (
            <View key={`${o.tier}-${i}`} style={{ paddingVertical: space.xs }}>
              <SlipRow
                label={o.tierLabel ? `${o.repairType}, ricambio ${o.tierLabel}` : o.repairType}
                hint={[o.tierDescription?.replace(/\.$/, ''), `circa ${formatDuration(o.durationMinutes)}`, `garanzia ${o.warrantyMonths} mesi`].filter(Boolean).join('. ')}
                value={formatEuro(o.priceCents)}
              />
              {o.isDowngrade ? (
                <View style={{ borderLeftWidth: 3, borderLeftColor: palette.siena, paddingLeft: space.m, marginTop: space.xs }}>
                  <Txt tone="inkAlert" variant="small" weight="600">
                    {DOWNGRADE_NOTE}
                  </Txt>
                </View>
              ) : null}
            </View>
          ))}
          {range ? (
            <>
              <ReceiptRule />
              <SlipRow label="Fascia di prezzo" hint="IVA inclusa" value={range} strong />
            </>
          ) : null}
        </>
      ) : null}
      <Txt tone="inkMuted" variant="small">
        {estimate.note}
      </Txt>
    </Slip>
  );
}
