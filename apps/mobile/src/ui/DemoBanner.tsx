import { View } from 'react-native';
import { useMeta } from '../lib/data';
import { palette, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

/** Fascia ben visibile quando l'API è in modalità dimostrativa. */
export function DemoBanner() {
  const { data } = useMeta();
  if (!data?.demoMode) return null;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel="Versione dimostrativa. Dati di prova, nessun pagamento reale."
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: palette.oro,
        borderRadius: radius.carta,
        paddingHorizontal: space.m,
        paddingVertical: space.s,
      }}
    >
      <View style={{ backgroundColor: palette.oro, borderRadius: 3, paddingHorizontal: 6, paddingVertical: 1 }}>
        <Txt variant="caption" tone="onGold" weight="700">
          Demo
        </Txt>
      </View>
      <Txt variant="small" tone="secondary" style={{ flex: 1 }}>
        Dati di prova. Nessun pagamento è reale.
      </Txt>
    </View>
  );
}
