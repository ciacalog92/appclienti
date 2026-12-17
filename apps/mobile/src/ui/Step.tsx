import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { palette, space } from '../theme/tokens';
import { Txt } from './Txt';

/** Passo numerato di un percorso (prenotazione, acquisto piano). */
export function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: ReactNode }) {
  const t = useTheme();
  const size = 28 * t.scale;
  return (
    <View style={{ gap: space.m }}>
      <View accessible accessibilityRole="header" accessibilityLabel={`Passo ${n}: ${title}${done ? ', completato' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 1.5,
            borderColor: palette.oro,
            backgroundColor: done ? palette.oro : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Txt variant="small" weight="700" tone={done ? 'onGold' : 'gold'} tabular>
            {String(n)}
          </Txt>
        </View>
        <Txt serif variant="h3" tone="gold" style={{ flex: 1 }}>
          {title}
        </Txt>
      </View>
      {children}
    </View>
  );
}
