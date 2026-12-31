import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type PressableProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, radius, space } from '../theme/tokens';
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
  /** Bottone scuro sopra le superfici chiare. */
  /** Accesso con un account esterno: grigio, testo neutro, logo a sinistra. */
  social: { bg: palette.neroRialzato2, bgPressed: palette.premuto, text: 'primary' },
  ink: { bg: palette.inchiostro, bgPressed: palette.inchiostroSpento, text: 'onInk' },
});

export function Button({ label, variant = 'primary', busy, disabled, hint, full = true, icon, ...rest }: ButtonProps) {
  const t = useTheme();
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
        // Disattivato: superficie piena e testo spento, non trasparenza (sotto le barre di vetro si vedrebbero i contenuti).
        backgroundColor: off && !busy ? (variant === 'quiet' ? 'transparent' : palette.neroRialzato2) : pressed ? s.bgPressed : s.bg,
        transform: [{ scale: pressed && variant !== 'quiet' ? 0.985 : 1 }],
      })}
      {...rest}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        {busy ? <ActivityIndicator color={variant === 'primary' ? palette.suOro : variant === 'ink' ? palette.suInchiostro : palette.oro} /> : icon ?? null}
        <Txt variant="body" tone={off && !busy ? 'tertiary' : s.text} weight="600" align="center">
          {label}
        </Txt>
      </View>
    </Pressable>
  );
}
