import { View } from 'react-native';
import { palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

type Kind = 'neutral' | 'action' | 'success' | 'demo';

/** Etichetta di stato a capsula. "action" (rosso) solo quando serve una scelta del cliente. */
export function Pill({ label, kind = 'neutral' }: { label: string; kind?: Kind }) {
  const s = {
    neutral: { bg: palette.oroVelo, tone: 'gold' as const },
    action: { bg: palette.sienaVelo, tone: 'alert' as const },
    success: { bg: palette.verdeVelo, tone: 'success' as const },
    demo: { bg: palette.oroPieno, tone: 'onGold' as const },
  }[kind];
  return (
    <View style={{ alignSelf: 'flex-start', flexShrink: 1, backgroundColor: s.bg, borderRadius: radius.chip, paddingHorizontal: space.s + 2, paddingVertical: 3 }}>
      <Txt variant="caption" tone={s.tone} weight="600">
        {label}
      </Txt>
    </View>
  );
}
