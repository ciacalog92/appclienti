import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatDate, type DeviceDTO } from '@bottega/shared';
import { brand, radius, space } from '../theme/tokens';
import { Monogram } from './Cornice';
import { Txt } from './Txt';

/**
 * La tessera del dispositivo: una carta scura con un velo d'accento, come una
 * carta nel Wallet. È l'elemento distintivo dell'app.
 */
export function Tessera({ device }: { device: DeviceDTO }) {
  const activeWarranty = device.warranties.find((w) => w.active);
  const details = [device.capacityGb ? `${device.capacityGb} GB` : null, device.color].filter(Boolean).join(', ');
  return (
    <View style={{ borderRadius: radius.tessera, overflow: 'hidden', borderWidth: 0.5, borderColor: brand.bordo, backgroundColor: brand.fondo }}>
      <Svg accessible={false} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="tessera" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={brand.riflesso} />
            <Stop offset="0.55" stopColor={brand.fondo} />
            <Stop offset="1" stopColor={brand.fondo} />
          </LinearGradient>
          <LinearGradient id="riflesso" x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor={brand.oro} stopOpacity="0.16" />
            <Stop offset="0.5" stopColor={brand.oro} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#tessera)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#riflesso)" />
      </Svg>
      <View style={{ padding: space.xl, gap: space.xl }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.m }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="small" style={{ color: brand.oro }} weight="600">
              {device.nickname ?? device.categoryLabel}
            </Txt>
            <Txt variant="h1" style={{ color: brand.testo }}>{device.model}</Txt>
            {details ? <Txt style={{ color: brand.secondario }}>{details}</Txt> : null}
          </View>
          <Monogram size={34} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xl }}>
          <Fact label="Batteria" value={device.battery ? `${device.battery.healthPct}%` : 'Da misurare'} />
          <Fact
            label={activeWarranty?.kind === 'shop' ? 'Garanzia riparazione' : 'Garanzia'}
            value={activeWarranty ? `fino al ${formatDate(activeWarranty.until)}` : 'Non attiva'}
          />
          <Fact label="Piano" value={device.coveredBy?.planName ?? 'Nessuno'} />
        </View>
        {device.serialMasked || device.imeiMasked ? (
          <Txt variant="small" tabular style={{ letterSpacing: 1, color: brand.secondario }}>
            {device.serialMasked ? `Seriale ${device.serialMasked}` : `IMEI ${device.imeiMasked}`}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ gap: 2, minWidth: 84 }}>
      <Txt variant="caption" style={{ color: brand.secondario }}>
        {label}
      </Txt>
      <Txt variant="small" weight="600" style={{ color: brand.testo }}>
        {value}
      </Txt>
    </View>
  );
}
