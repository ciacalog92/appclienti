import { Image, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { brand, scheme, space } from '../theme/tokens';
import { Card } from './Card';
import { Txt } from './Txt';
import { CLOCK_HEADER } from './dock/ClockPlate';
import { useSideGeometry } from './dock/SideDock';

export const Cornice = Card;

/** Stesso tracciato del generatore per le icone native e PWA. */
export function Monogram({ size = 44 }: { size?: number }) {
  return (
    <Svg accessible={false} width={size} height={size} viewBox="0 0 48 44">
      <Path fill={brand.oro} fillRule="evenodd" d="M2 5h14c11 0 14 11 8 16 8 5 5 18-7 18H2V25l7 4v3h8a3.8 3.8 0 0 0 0-7H9l-7-4zm7 7v6h7a3 3 0 0 0 0-6zM23.5 5H48l-4 7h-5v27h-7V12h-2.5a15 15 0 0 0-6-7" />
    </Svg>
  );
}

export function Insegna({ size = 'grande' }: { size?: 'grande' | 'piccola' }) {
  const grande = size === 'grande';
  return (
    <View accessible accessibilityLabel="Bottega Tech Siena" style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
      <Monogram size={grande ? 44 : 36} />
      <View style={{ flexShrink: 1 }}>
        <Txt weight="700" style={{ color: brand.testo, fontSize: grande ? 22 : 19, lineHeight: grande ? 26 : 23, letterSpacing: -0.65 }}>
          Bottega Tech
        </Txt>
        <Txt weight="600" style={{ color: brand.oroChiaro, fontSize: 10, lineHeight: 14, letterSpacing: 3 }}>SIENA</Txt>
      </View>
    </View>
  );
}

export const contentWidth = 680;

/** Il telefono è decorativo. Un titolo lungo o testo grande ha tutta la riga. */
export function StudioHeader({ title, subtitle, illustrated, inset = 0 }: {
  title: string; subtitle?: string; illustrated: boolean;
  /** Fascia a destra occupata dal dock laterale, da togliere alla larghezza utile. */
  inset?: number;
}) {
  const { width, fontScale } = useWindowDimensions();
  const { senior } = useTheme();
  const insets = useSafeAreaInsets();
  const { clock } = useSideGeometry();
  const panel = Math.min(contentWidth, width - inset - insets.left);
  const showArt = illustrated && !senior && fontScale <= 1.12 && panel >= 320 &&
    title.split('\n').every((line) => line.length <= 13);
  const fontSize = Math.min(36, Math.floor(panel * 0.083));
  const imageSize = Math.min(426, panel * 0.92);
  return (
    // Il fondo nero e l'immagine arrivano fino al bordo dello schermo, i testi no.
    <View style={{ backgroundColor: brand.fondo, paddingRight: inset, overflow: 'hidden' }}>
      <View style={{
        width: '100%', maxWidth: contentWidth, alignSelf: 'center',
        paddingHorizontal: space.xl, paddingTop: space.l, paddingBottom: space.xxl, gap: space.s,
        justifyContent: 'center', minHeight: Math.max(showArt ? imageSize * 0.48 : 0, clock ? CLOCK_HEADER : 0),
      }}>
        {showArt ? (
          <Image
            accessible={false}
            source={require('../../assets/studio-phone.png')}
            resizeMode="contain"
            style={{ position: 'absolute', width: imageSize, height: imageSize, left: panel * 0.45, top: '50%', marginTop: -imageSize * 0.43 }}
          />
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
          <View style={{ backgroundColor: brand.oro, width: 21, height: 2 }} />
          <Txt variant="caption" weight="700" style={{ color: brand.oro, fontSize: 11, letterSpacing: 1.7 }}>AREA CLIENTI</Txt>
        </View>
        <View style={{ gap: space.s, width: showArt ? '52%' : '100%' }}>
          <Txt variant="display" style={[{ color: brand.testo }, showArt ? { fontSize, lineHeight: fontSize + 4 } : null]}>
            {title}<Txt accessible={false} style={{ color: brand.oro, fontSize: showArt ? fontSize : 32, lineHeight: showArt ? fontSize + 4 : 36 }} weight="700">.</Txt>
          </Txt>
          {subtitle ? <Txt variant="small" style={{ color: brand.secondario }}>{subtitle}</Txt> : null}
        </View>
      </View>
    </View>
  );
}

export function SienaFooter({ disclaimer }: { disclaimer?: string | null }) {
  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      <Image accessible={false} source={require('../../assets/siena.png')} resizeMode="contain" style={{ width: 216, maxWidth: '100%', height: 46, tintColor: scheme === 'dark' ? brand.oro : undefined }} />
      <Txt variant="small" weight="600" align="center">Bottega Tech Siena</Txt>
      <Txt variant="caption" tone="secondary" align="center">
        {disclaimer || 'Negozio indipendente. Non siamo un centro autorizzato Apple.'}
      </Txt>
    </View>
  );
}
