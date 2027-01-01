import { useId, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type PressableProps } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { brand, palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'ink' | 'social';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: Variant;
  busy?: boolean;
  /** Testo aggiuntivo letto da VoiceOver/TalkBack. */
  hint?: string;
  full?: boolean;
  /** Icona prima del testo (es. logo di Google o Apple). */
  icon?: ReactNode;
}

const styles = (): Record<Variant, { bg: string; bgPressed: string; text: 'onGold' | 'onInk' | 'gold' | 'alert' | 'primary' }> => ({
  /** Bottone pieno nel colore d'accento: l'azione principale della schermata. */
  primary: { bg: palette.oroPieno, bgPressed: palette.oroPremuto, text: 'onGold' },
  /** Bottone grigio con testo nel colore d'accento. */
  secondary: { bg: palette.neroRialzato2, bgPressed: palette.premuto, text: 'gold' },
  quiet: { bg: 'transparent', bgPressed: palette.neroRialzato2, text: 'gold' },
  danger: { bg: palette.neroRialzato2, bgPressed: palette.premuto, text: 'alert' },
  /** Accesso con un account esterno: grigio, testo neutro, logo a sinistra. */
  social: { bg: palette.neroRialzato2, bgPressed: palette.premuto, text: 'primary' },
  /** Contrasto invertito sui documenti. */
  ink: { bg: palette.inchiostro, bgPressed: palette.inchiostroSpento, text: 'onInk' },
});

export function Button({ label, variant = 'primary', busy, disabled, hint, full = true, icon, ...rest }: ButtonProps) {
  const t = useTheme();
  const gradient = 'bt' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = styles()[variant];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      hitSlop={4}
      style={({ pressed }) => ({
        minHeight: t.minTouch,
        alignSelf: full ? 'stretch' : 'flex-start',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: space.xl,
        paddingVertical: space.s,
        borderRadius: radius.bottone,
        overflow: 'hidden',
        maxWidth: '100%',
        // Disattivato: superficie piena e testo terziario, così resta leggibile
        // anche sopra il vetro (niente trasparenza che lascia vedere il contenuto).
        backgroundColor: off && !busy ? (variant === 'quiet' ? 'transparent' : palette.neroRialzato2) : pressed ? s.bgPressed : s.bg,
        transform: [{ scale: pressed && variant !== 'quiet' ? 0.985 : 1 }],
      })}
      {...rest}
    >
      {({ pressed }) => (
        <>
          {variant === 'primary' && !pressed && !(off && !busy) ? (
            <Svg accessible={false} pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0 }} width="100%" height="100%">
              <Defs>
                <LinearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="25%">
                  <Stop offset="0" stopColor={brand.oroChiaro} />
                  <Stop offset="1" stopColor={brand.oroScuro} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${gradient})`} />
            </Svg>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, maxWidth: '100%' }}>
            {busy ? <ActivityIndicator color={variant === 'primary' ? palette.suOro : variant === 'ink' ? palette.suInchiostro : palette.oro} /> : icon ?? null}
            <Txt variant="body" tone={off && !busy ? 'tertiary' : s.text} weight={variant === 'primary' ? '700' : '600'} align="center" style={{ flexShrink: 1 }}>
              {label}
            </Txt>
          </View>
        </>
      )}
    </Pressable>
  );
}
