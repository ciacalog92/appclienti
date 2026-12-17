import { View, type ViewProps } from 'react-native';
import { fonts, palette, space } from '../theme/tokens';
import { Txt } from './Txt';

/**
 * La cornice dell'insegna: doppio filetto d'oro con angoli quadri, come le
 * vecchie insegne dipinte delle botteghe senesi. È l'unico elemento
 * decorativo dell'app: si usa per l'insegna e per la "tessera" del dispositivo.
 */
export function Cornice({ children, style, padded = true, ...rest }: ViewProps & { padded?: boolean }) {
  return (
    <View style={[{ borderWidth: 1.5, borderColor: palette.oro, padding: 4, backgroundColor: palette.nero }, style]} {...rest}>
      <View style={{ borderWidth: 0.75, borderColor: palette.oro, padding: padded ? space.l : 0 }}>{children}</View>
      {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
        <View
          key={c}
          accessible={false}
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: 7,
            height: 7,
            backgroundColor: palette.oro,
            top: c[0] === 't' ? 0 : undefined,
            bottom: c[0] === 'b' ? 0 : undefined,
            left: c[1] === 'l' ? 0 : undefined,
            right: c[1] === 'r' ? 0 : undefined,
          }}
        />
      ))}
    </View>
  );
}

/** Insegna con il nome della bottega. */
export function Insegna({ size = 'grande' }: { size?: 'grande' | 'piccola' }) {
  const grande = size === 'grande';
  return (
    <Cornice accessible accessibilityRole="header" accessibilityLabel="Bottega Tech, Siena">
      <View style={{ alignItems: 'center', paddingVertical: grande ? space.l : space.xs }}>
        <Txt serif variant={grande ? 'display' : 'h2'} tone="gold" style={{ letterSpacing: 1.5 }}>
          Bottega Tech
        </Txt>
        <View style={{ height: 1, alignSelf: 'stretch', marginHorizontal: grande ? space.xxl : space.huge, backgroundColor: palette.oro, marginVertical: grande ? space.s : space.xs }} />
        <Txt variant={grande ? 'lead' : 'small'} tone="secondary" style={{ fontFamily: fonts.insegnaCorsivo }} maxFontSizeMultiplier={1.4}>
          Riparazioni a Siena
        </Txt>
      </View>
    </Cornice>
  );
}
