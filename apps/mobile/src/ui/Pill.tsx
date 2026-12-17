import { View } from 'react-native';
import { palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

type Kind = 'neutral' | 'action' | 'success' | 'demo';

/** Etichetta di stato. "action" (terra di Siena) solo quando serve una scelta del cliente. */
export function Pill({ label, kind = 'neutral' }: { label: string; kind?: Kind }) {
  const s = {
    neutral: { bg: 'transparent', border: palette.oro, tone: 'gold' as const },
    action: { bg: palette.siena, border: palette.siena, tone: 'primary' as const },
    success: { bg: 'transparent', border: palette.verdeSulNero, tone: 'success' as const },
    demo: { bg: palette.oro, border: palette.oro, tone: 'onGold' as const },
  }[kind];
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        borderWidth: 1,
        borderColor: s.border,
        backgroundColor: s.bg,
        borderRadius: radius.chip,
        paddingHorizontal: space.s + 2,
        paddingVertical: 3,
      }}
    >
      <Txt variant="small" tone={s.tone} weight="600">
        {label}
      </Txt>
    </View>
  );
}
