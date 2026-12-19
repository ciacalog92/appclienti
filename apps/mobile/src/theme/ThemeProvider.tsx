import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { SENIOR_SCALE, touch, typeScale, type TypeVariant } from './tokens';

export interface Theme {
  senior: boolean;
  /** Dimensione e interlinea di una variante, già scalate per la modalità senior. */
  type: (v: TypeVariant) => { fontSize: number; lineHeight: number };
  /** Altezza minima di bottoni e righe toccabili. */
  minTouch: number;
  /** Fattore per spaziature che crescono con il testo. */
  scale: number;
}

const ThemeContext = createContext<Theme | null>(null);

export function makeTheme(senior: boolean): Theme {
  const scale = senior ? SENIOR_SCALE : 1;
  return {
    senior,
    scale,
    minTouch: senior ? touch.senior : touch.standard,
    type: (v) => ({ fontSize: Math.round(typeScale[v].size * scale), lineHeight: Math.round(typeScale[v].line * scale) }),
  };
}

export function ThemeProvider({ senior, children }: { senior: boolean; children: ReactNode }) {
  const theme = useMemo(() => makeTheme(senior), [senior]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme fuori da ThemeProvider');
  return t;
}
