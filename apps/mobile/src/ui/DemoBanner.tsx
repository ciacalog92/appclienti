import { View } from 'react-native';
import { useMeta } from '../lib/data';
import { palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

/** Avviso discreto ma sempre presente quando l'API è in modalità dimostrativa. */
export function DemoBanner() {
  const { data } = useMeta();
  if (!data?.demoMode) return null;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel="Versione dimostrativa. Dati di prova, nessun pagamento reale."
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, alignSelf: 'flex-start', backgroundColor: palette.oroVelo, borderRadius: radius.chip, paddingLeft: 4, paddingRight: space.m, paddingVertical: 4 }}
    >
      <View style={{ backgroundColor: palette.oroPieno, borderRadius: radius.chip, paddingHorizontal: 8, paddingVertical: 1 }}>
        <Txt variant="caption" tone="onGold" weight="700">
          Demo
        </Txt>
      </View>
      <Txt variant="caption" tone="gold" weight="500" style={{ flexShrink: 1 }}>
        Dati di prova, nessun pagamento reale
      </Txt>
    </View>
  );
}
