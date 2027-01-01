import { Text, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, type TypeVariant } from '../theme/tokens';

export type Tone = 'primary' | 'secondary' | 'tertiary' | 'gold' | 'alert' | 'success' | 'ink' | 'inkMuted' | 'inkGold' | 'inkAlert' | 'inkSuccess' | 'onGold' | 'onInk';

const toneColor = (): Record<Tone, string> => ({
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
  onGold: palette.suOro,
  onInk: palette.suInchiostro,
});

const defaultWeight: Record<TypeVariant, TextStyle['fontWeight']> = {
  display: '700',
  h1: '700',
  h2: '700',
  h3: '600',
  lead: '600',
  body: '400',
  small: '400',
  caption: '400',
};

export interface TxtProps extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
  /** Titolo enfatizzato (grassetto). Nome storico: non è più un carattere graziato. */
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
      maxFontSizeMultiplier={isHeading ? 1.6 : 2.4}
      {...rest}
      style={[
        t.type(variant),
        { color: toneColor()[tone], textAlign: align, fontWeight: weight ?? (serif ? '700' : defaultWeight[variant]) },
        isHeading ? { letterSpacing: variant === 'display' ? -1.05 : -0.55 } : null,
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  );
}
