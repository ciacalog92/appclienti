import { ActivityIndicator, Pressable, View, type PressableProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'ink';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: Variant;
  busy?: boolean;
  /** Testo aggiuntivo letto da VoiceOver/TalkBack. */
  hint?: string;
  full?: boolean;
}

const styles: Record<Variant, { bg: string; bgPressed: string; text: 'onGold' | 'gold' | 'alert' | 'primary' }> = {
  /** Bottone pieno d'oro: l'azione principale della schermata. */
  primary: { bg: palette.oro, bgPressed: palette.oroPremuto, text: 'onGold' },
  /** Bottone grigio con testo d'oro, come i bottoni "tinted" di iOS. */
  secondary: { bg: palette.neroRialzato2, bgPressed: '#EDE8DC', text: 'gold' },
  quiet: { bg: 'transparent', bgPressed: palette.neroRialzato2, text: 'gold' },
  danger: { bg: palette.neroRialzato, bgPressed: palette.sienaVelo, text: 'alert' },
  /** Bottone scuro sopra le superfici chiare. */
  ink: { bg: palette.neroRialzato2, bgPressed: '#EDE8DC', text: 'gold' },
};

export function Button({ label, variant = 'primary', busy, disabled, hint, full = true, ...rest }: ButtonProps) {
  const t = useTheme();
  const s = styles[variant];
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
        backgroundColor: off && !busy && variant === 'primary' ? palette.disabilitato : pressed ? s.bgPressed : s.bg,
        borderWidth: variant === 'danger' ? 1 : 0,
        borderColor: palette.sienaVelo,
        opacity: off && !busy && variant !== 'primary' ? 0.4 : 1,
        transform: [{ scale: pressed && variant !== 'quiet' ? 0.985 : 1 }],
      })}
      {...rest}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        {busy ? <ActivityIndicator color={variant === 'primary' ? '#FFFFFF' : palette.oro} /> : null}
        <Txt variant="body" tone={off && !busy && variant === 'primary' ? 'onGold' : s.text} weight="600" align="center">
          {label}
        </Txt>
      </View>
    </Pressable>
  );
}
