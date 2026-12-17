import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, space } from '../theme/tokens';
import { IconChevron } from './Icons';
import { Txt } from './Txt';

/** Riga di elenco toccabile sul nero, con filetto sottile sotto. */
export function ListRow({
  title,
  subtitle,
  meta,
  left,
  right,
  onPress,
  accessibilityHint,
  last,
}: {
  title: string;
  subtitle?: string | null;
  meta?: string | null;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityHint?: string;
  last?: boolean;
}) {
  const t = useTheme();
  const label = [title, subtitle, meta].filter(Boolean).join('. ');
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, flex: 1 }}>
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="lead" weight="500">
          {title}
        </Txt>
        {subtitle ? <Txt tone="secondary">{subtitle}</Txt> : null}
        {meta ? (
          <Txt variant="small" tone="tertiary">
            {meta}
          </Txt>
        ) : null}
      </View>
      {right}
      {onPress ? <IconChevron /> : null}
    </View>
  );
  const rowStyle = {
    minHeight: t.minTouch + 8,
    paddingVertical: space.m,
    borderBottomWidth: last ? 0 : 1,
    borderBottomColor: palette.filetto,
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
      style={({ pressed }) => [rowStyle, pressed ? { backgroundColor: palette.neroRialzato } : null]}
    >
      {content}
    </Pressable>
  );
}
