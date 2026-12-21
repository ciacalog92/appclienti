import type { ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, space } from '../theme/tokens';
import { IconChevron } from './Icons';
import { Txt } from './Txt';

/** Riga di un elenco raggruppato (da usare dentro <Group>). */
export function ListRow({
  title,
  subtitle,
  meta,
  left,
  right,
  onPress,
  accessibilityHint,
  destructive,
}: {
  title: string;
  subtitle?: string | null;
  meta?: string | null;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityHint?: string;
  /** Compatibilità: i separatori ora li disegna <Group>. */
  last?: boolean;
  destructive?: boolean;
}) {
  const t = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stackMeta = t.senior || width < 375 || fontScale > 1.15;
  const label = [title, subtitle, meta].filter(Boolean).join('. ');
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, flex: 1 }}>
      {left}
      <View style={{ flex: 1, gap: 3 }}>
        <Txt weight="600" tone={destructive ? 'alert' : 'primary'}>{title}</Txt>
        {subtitle ? (
          <Txt variant="small" tone="secondary">
            {subtitle}
          </Txt>
        ) : null}
        {meta ? (
          <Txt variant="small" tone="tertiary">
            {meta}
          </Txt>
        ) : null}
        {stackMeta ? right : null}
      </View>
      {!stackMeta ? right : null}
      {onPress ? <IconChevron /> : null}
    </View>
  );
  const rowStyle = {
    minHeight: t.minTouch,
    paddingVertical: space.m + 2,
    paddingHorizontal: space.l,
    flexDirection: 'row' as const,
  };
  if (!onPress)
    return (
      <View accessible accessibilityLabel={label} style={rowStyle}>
        {content}
      </View>
    );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [rowStyle, pressed ? { backgroundColor: palette.neroRialzato2 } : null]}
    >
      {content}
    </Pressable>
  );
}
