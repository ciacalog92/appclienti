import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatDate, type DeviceDTO } from '@bottega/shared';
import { palette, radius, space } from '../theme/tokens';
import { Monogram } from './Cornice';
import { Txt } from './Txt';

/**
 * La tessera del dispositivo: una carta scura con riflesso d'oro, come una
 * carta nel Wallet. È l'elemento distintivo dell'app.
 */
export function Tessera({ device }: { device: DeviceDTO }) {
  const activeWarranty = device.warranties.find((w) => w.active);
  const details = [device.capacityGb ? `${device.capacityGb} GB` : null, device.color].filter(Boolean).join(', ');
  return (
    <View style={{ borderRadius: radius.tessera, overflow: 'hidden', borderWidth: 0.5, borderColor: 'rgba(217,174,85,0.35)' }}>
      <Svg accessible={false} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="tessera" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#3A2F1C" />
            <Stop offset="0.45" stopColor="#1E1A14" />
            <Stop offset="1" stopColor="#0E0D0B" />
          </LinearGradient>
          <LinearGradient id="riflesso" x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor="#D9AE55" stopOpacity="0.22" />
            <Stop offset="0.5" stopColor="#D9AE55" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#tessera)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#riflesso)" />
      </Svg>
      <View style={{ padding: space.xl, gap: space.xl }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.m }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="small" tone="gold" weight="600">
              {device.nickname ?? device.categoryLabel}
            </Txt>
            <Txt variant="h1">{device.model}</Txt>
            {details ? <Txt tone="secondary">{details}</Txt> : null}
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
          <Txt variant="small" tone="tertiary" tabular style={{ letterSpacing: 1 }}>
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
      <Txt variant="caption" tone="tertiary">
        {label}
      </Txt>
      <Txt variant="small" weight="600" style={{ color: palette.avorio }}>
        {value}
      </Txt>
    </View>
  );
}
