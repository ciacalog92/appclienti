import { View } from 'react-native';
import { formatDate, type DeviceDTO } from '@bottega/shared';
import { palette, space } from '../theme/tokens';
import { Cornice } from './Cornice';
import { Txt } from './Txt';

/** La "tessera" del dispositivo: la stessa cornice dell'insegna, con i dati essenziali. */
export function Tessera({ device }: { device: DeviceDTO }) {
  const activeWarranty = device.warranties.find((w) => w.active);
  const details = [device.capacityGb ? `${device.capacityGb} GB` : null, device.color].filter(Boolean).join(', ');
  return (
    <Cornice>
      <View style={{ gap: space.m }}>
        <View style={{ gap: 2 }}>
          <Txt variant="small" tone="secondary">
            {device.nickname ?? device.categoryLabel}
          </Txt>
          <Txt serif variant="h2" tone="gold">
            {device.model}
          </Txt>
          {details ? <Txt tone="secondary">{details}</Txt> : null}
        </View>
        <View style={{ height: 1, backgroundColor: palette.filetto }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xl }}>
          <Fact label="Batteria" value={device.battery ? `${device.battery.healthPct}%` : 'Da misurare'} />
          <Fact
            label={activeWarranty?.kind === 'shop' ? 'Garanzia riparazione' : 'Garanzia'}
            value={activeWarranty ? `fino al ${formatDate(activeWarranty.until)}` : 'Non attiva'}
          />
          <Fact label="Piano" value={device.coveredBy?.planName ?? 'Nessuno'} />
        </View>
        {device.serialMasked || device.imeiMasked ? (
          <Txt variant="small" tone="tertiary" tabular>
            {device.serialMasked ? `Seriale ${device.serialMasked}` : `IMEI ${device.imeiMasked}`}
          </Txt>
        ) : null}
      </View>
    </Cornice>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ gap: 2, minWidth: 90 }}>
      <Txt variant="small" tone="tertiary">
        {label}
      </Txt>
      <Txt weight="600">{value}</Txt>
    </View>
  );
}
