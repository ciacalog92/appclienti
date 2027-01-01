import { View, type ViewProps } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { palette, radius, space } from '../theme/tokens';
import { Txt, type TxtProps } from './Txt';

/**
 * Il foglietto chiaro: prezzi, preventivi, ricevute e documenti stanno qui,
 * leggibili come la carta che il negozio consegna al banco.
 */
export function Slip({ children, style, ...rest }: ViewProps) {
  return (
    <View
      style={[
        { backgroundColor: palette.carta, borderRadius: radius.carta, borderColor: palette.cartaFiletto, borderWidth: 1, padding: space.l },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

/** Divisorio tratteggiato prima dei totali, come sulla ricevuta. */
export function ReceiptRule() {
  return (
    <View accessible={false} style={{ height: 2, marginVertical: space.m }}>
      <Svg width="100%" height={2}>
        <Line x1="0" y1="1" x2="100%" y2="1" stroke={palette.inchiostroSpento} strokeWidth={1} strokeDasharray="4 4" />
      </Svg>
    </View>
  );
}

/** Riga etichetta / valore. Il valore è allineato a destra con cifre fisse. */
export function SlipRow({
  label,
  value,
  hint,
  strong,
  valueTone = 'ink',
}: {
  label: string;
  value: string;
  hint?: string | null;
  strong?: boolean;
  valueTone?: TxtProps['tone'];
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}${hint ? `. ${hint}` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: space.xs, gap: space.m }}
    >
      <View style={{ flex: 1 }}>
        <Txt tone="ink" variant={strong ? 'lead' : 'body'} weight={strong ? '600' : '400'}>
          {label}
        </Txt>
        {hint ? (
          <Txt tone="inkMuted" variant="small">
            {hint}
          </Txt>
        ) : null}
      </View>
      <Txt tone={valueTone} variant={strong ? 'h3' : 'body'} weight={strong ? '700' : '500'} tabular>
        {value}
      </Txt>
    </View>
  );
}
