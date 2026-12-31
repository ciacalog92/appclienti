/**
 * Vetro ("Liquid Glass") per il livello di navigazione dell'app.
 *
 * Regole seguite, dalle linee guida di Apple:
 * - il vetro sta solo sul livello più in alto, quello di navigazione e controlli
 *   (barra delle schede, barre di azioni in basso); i contenuti restano su
 *   superfici piene, quindi prezzi, preventivi e documenti non cambiano;
 * - poco vetro e mai vetro sopra vetro;
 * - variante "regular": sfoca e regola la luminosità di ciò che c'è sotto, per
 *   tenere leggibile il testo; sopra si usano colori vivi (l'accento e il testo pieno);
 * - forme concentriche: il raggio interno è quello esterno meno la distanza;
 * - chi attiva "Riduci trasparenza" o "Aumenta contrasto" vede superfici piene,
 *   chi attiva "Riduci movimento" non vede animazioni.
 *
 * Sul web il vetro è CSS (backdrop-filter), con valori per il tema giorno e
 * notte; su iPhone e Android, senza moduli nativi in più, è la superficie
 * quasi piena della barra.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { palette, scheme } from '../theme/tokens';

const isWeb = Platform.OS === 'web';

/** Valori del vetro per il tema notte e giorno (variante "regular" di Apple). */
const TINTE = {
  dark: {
    fondo: 'rgba(30,30,32,0.58)',
    luce: 'rgba(255,255,255,0.11)',
    bordo: 'rgba(255,255,255,0.17)',
    riflesso: 'rgba(255,255,255,0.22)',
    ombra: '0 12px 32px rgba(0,0,0,0.5)',
    sel: 'rgba(255,255,255,0.14)',
    selRiflesso: 'rgba(255,255,255,0.28)',
    pieno: 'rgba(28,28,30,0.97)',
  },
  light: {
    fondo: 'rgba(255,255,255,0.6)',
    luce: 'rgba(255,255,255,0.55)',
    bordo: 'rgba(0,0,0,0.08)',
    riflesso: 'rgba(255,255,255,0.9)',
    ombra: '0 10px 30px rgba(0,0,0,0.14)',
    sel: 'rgba(0,0,0,0.07)',
    selRiflesso: 'rgba(255,255,255,0.7)',
    pieno: 'rgba(255,255,255,0.97)',
  },
} as const;

/** CSS del vetro per il tema corrente. Le preferenze di sistema sono media query. */
function css() {
  const g = TINTE[scheme];
  return `
.bt-glass, .bt-glass-bar {
  background-color: ${g.fondo};
  background-image: linear-gradient(180deg, ${g.luce} 0%, rgba(255,255,255,0) 55%);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  backdrop-filter: blur(24px) saturate(180%);
}
.bt-glass {
  border: 0.5px solid ${g.bordo};
  box-shadow: inset 0 1px 0 ${g.riflesso}, inset 0 -0.5px 0 ${g.bordo}, ${g.ombra};
}
.bt-glass-bar { border-bottom: 0.5px solid ${g.bordo}; }
.bt-glass-sel { background-color: ${g.sel}; box-shadow: inset 0 0.5px 0 ${g.selRiflesso}; }
.bt-press { transition: transform 260ms cubic-bezier(0.2, 0.9, 0.3, 1.25), background-color 200ms ease; }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .bt-glass, .bt-glass-bar { background-color: ${g.pieno}; }
}
@media (prefers-reduced-transparency: reduce) {
  .bt-glass, .bt-glass-bar { background-color: ${palette.neroRialzato}; background-image: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
}
@media (prefers-contrast: more) {
  .bt-glass, .bt-glass-bar { background-color: ${palette.neroRialzato}; background-image: none; -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; }
  .bt-glass { border: 1px solid ${palette.avorioTenue}; }
  .bt-glass-sel { background-color: ${palette.neroRialzato2}; box-shadow: inset 0 0 0 1.5px ${palette.oro}; }
}
@media (prefers-reduced-motion: reduce) {
  .bt-press { transition: none; }
}
`;
}

let cssScheme: string | null = null;
function ensureCss() {
  if (!isWeb || typeof document === 'undefined' || cssScheme === scheme) return;
  cssScheme = scheme;
  let el = document.getElementById('bt-glass') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'bt-glass';
    document.head.appendChild(el);
  }
  el.textContent = css();
}

/** Aggiunge classi CSS al nodo DOM di una View (solo web). */
function useWebClass(className: string) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const useIso = isWeb ? useLayoutEffect : useEffect;
  useIso(() => {
    if (!isWeb) return;
    ensureCss();
    const node = ref.current as unknown as HTMLElement | null;
    if (!node?.classList) return;
    const names = className.split(' ').filter(Boolean);
    node.classList.add(...names);
    return () => node.classList.remove(...names);
  }, [className]);
  return ref;
}

/** Fallback nativo: superficie scura quasi piena con filetto chiaro. */
const nativeGlass = (): ViewStyle => ({
  backgroundColor: palette.barra,
  borderWidth: 0.5,
  borderColor: palette.filetto,
  shadowColor: '#000',
  shadowOpacity: 0.5,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 8 },
  elevation: 12,
});

type Kind = 'glass' | 'selection' | 'bar';
const CLASS: Record<Kind, string> = { glass: 'bt-glass', selection: 'bt-glass-sel', bar: 'bt-glass-bar' };
const NATIVE: Record<Kind, () => ViewStyle> = {
  glass: nativeGlass,
  selection: () => ({ backgroundColor: palette.neroRialzato2 }),
  bar: () => ({ backgroundColor: palette.barra, borderBottomWidth: 0.5, borderBottomColor: palette.filetto }),
};

/** Superficie di vetro. `kind="selection"` è l'evidenziazione dentro una superficie di vetro, non un secondo vetro. */
export function Glass({ kind = 'glass', style, children, ...rest }: ViewProps & { kind?: Kind; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const ref = useWebClass(CLASS[kind]);
  return (
    <View ref={ref} style={[isWeb ? null : NATIVE[kind](), style]} {...rest}>
      {children}
    </View>
  );
}

/** Classe CSS per le transizioni di pressione (rispetta "Riduci movimento" sul web). */
export function usePressClass() {
  return useWebClass('bt-press');
}

/** "Riduci movimento" del sistema (iPhone, Android e browser). */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);
  return reduce;
}

/**
 * Collegamento tra le schermate e la barra delle schede: le schermate riferiscono
 * lo scorrimento (la barra si riduce scorrendo verso il basso e torna scorrendo
 * verso l'alto).
 */
export interface TabChrome {
  onScroll: (y: number) => void;
}

export const TabChromeContext = createContext<TabChrome | null>(null);

export function useTabChrome(): TabChrome | null {
  return useContext(TabChromeContext);
}
