import { Text, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { fonts, palette, type TypeVariant } from '../theme/tokens';

export type Tone = 'primary' | 'secondary' | 'tertiary' | 'gold' | 'alert' | 'success' | 'ink' | 'inkMuted' | 'inkGold' | 'inkAlert' | 'inkSuccess' | 'onGold';

const toneColor: Record<Tone, string> = {
  primary: palette.avorio,
  secondary: palette.avorioSpento,
  tertiary: palette.avorioTenue,
  gold: palette.oro,
  alert: palette.sienaSulNero,
  success: palette.verdeSulNero,
  ink: palette.inchiostro,
  inkMuted: palette.inchiostroSpento,
  inkGold: palette.oroBrunito,
  inkAlert: palette.siena,
  inkSuccess: palette.verde,
  onGold: palette.nero,
};

export interface TxtProps extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
  /** Carattere dell'insegna (Bodoni). Solo per titoli dal corpo 20 in su. */
  serif?: boolean;
  weight?: TextStyle['fontWeight'];
  /** Cifre a larghezza fissa per importi e orari. */
  tabular?: boolean;
  align?: TextStyle['textAlign'];
}

export function Txt({ variant = 'body', tone = 'primary', serif, weight, tabular, align, style, ...rest }: TxtProps) {
  const t = useTheme();
  const isHeading = variant === 'h1' || variant === 'h2' || variant === 'display';
  return (
    <Text
      accessibilityRole={isHeading ? 'header' : undefined}
      maxFontSizeMultiplier={serif ? 1.6 : 2.4}
      {...rest}
      style={[
        t.type(variant),
        { color: toneColor[tone], textAlign: align },
        serif ? { fontFamily: fonts.insegna } : { fontWeight: weight ?? (isHeading || variant === 'h3' ? '600' : '400') },
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  );
}
