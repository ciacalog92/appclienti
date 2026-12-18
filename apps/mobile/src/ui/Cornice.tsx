import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { palette, space } from '../theme/tokens';
import { Card } from './Card';
import { Txt } from './Txt';

/** Compatibilità: la vecchia cornice è ora una card. */
export const Cornice = Card;

/** Monogramma del negozio: B nel colore d'accento su antracite, angoli arrotondati come l'icona dell'app. */
export function Monogram({ size = 44 }: { size?: number }) {
  return (
    <View
      accessible={false}
      style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: palette.neroRialzato2, borderWidth: 0.5, borderColor: palette.filetto, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size * 0.5} height={size * 0.56} viewBox="0 0 20 24">
        <Path
          d="M3 2h7.2c4 0 6.3 1.9 6.3 5 0 2.1-1.2 3.5-3 4.1 2.4.5 3.9 2.2 3.9 4.7 0 3.5-2.6 5.7-6.9 5.7H3V2zm4 3.3v4.9h2.9c1.9 0 3-.9 3-2.5S11.8 5.3 9.9 5.3H7zm0 8v5.4h3.3c2.1 0 3.3-1 3.3-2.7s-1.2-2.7-3.3-2.7H7z"
          fill={palette.oro}
        />
      </Svg>
    </View>
  );
}

/** Marchio: monogramma, nome e luogo. */
export function Insegna({ size = 'grande' }: { size?: 'grande' | 'piccola' }) {
  const grande = size === 'grande';
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="Bottega Tech, riparazioni a Siena" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
      <Monogram size={grande ? 52 : 36} />
      <View>
        <Txt variant={grande ? 'h1' : 'h3'} weight="700">
          Bottega Tech
        </Txt>
        <Txt variant="small" tone="secondary">
          Riparazioni a Siena
        </Txt>
      </View>
    </View>
  );
}
