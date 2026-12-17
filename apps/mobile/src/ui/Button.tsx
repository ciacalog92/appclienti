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

const styles: Record<Variant, { bg: string; bgPressed: string; border: string; text: 'onGold' | 'gold' | 'alert' | 'primary' | 'ink' }> = {
  primary: { bg: palette.oro, bgPressed: palette.oroPremuto, border: palette.oro, text: 'onGold' },
  secondary: { bg: 'transparent', bgPressed: palette.neroRialzato, border: palette.oro, text: 'gold' },
  quiet: { bg: 'transparent', bgPressed: palette.neroRialzato, border: 'transparent', text: 'gold' },
  danger: { bg: 'transparent', bgPressed: palette.neroRialzato, border: palette.sienaSulNero, text: 'alert' },
  /** Bottone scuro da usare sopra la carta. */
  ink: { bg: palette.nero, bgPressed: palette.neroRialzato, border: palette.nero, text: 'primary' },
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
        borderWidth: 1.5,
        borderColor: s.border,
        backgroundColor: pressed ? s.bgPressed : s.bg,
        opacity: off && !busy ? 0.45 : 1,
      })}
      {...rest}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        {busy ? <ActivityIndicator color={variant === 'primary' ? palette.nero : palette.oro} /> : null}
        <Txt variant={t.senior ? 'lead' : 'body'} tone={s.text} weight="600" align="center">
          {label}
        </Txt>
      </View>
    </Pressable>
  );
}
