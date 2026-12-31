import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import { palette, scheme } from '../theme/tokens';

/**
 * Materiale "Liquid Glass" per i controlli che galleggiano sopra il contenuto
 * (pulsante del profilo, barra delle azioni). Stesso materiale del dock:
 * sfocatura, luce sul bordo e ombra morbida. Solo livello di navigazione,
 * mai sul contenuto e mai vetro sopra vetro.
 *
 * Accessibilità, come chiede Apple:
 * - Riduci trasparenza: superficie piena.
 * - Aumenta contrasto: superficie piena con bordo netto.
 * - Riduci movimento: niente animazione alla pressione.
 */
export type GlassTone = 'auto' | 'dark';

const ID = 'bt-glass';
let written = '';

function rules() {
  const light = {
    fondo: 'rgba(248,249,251,0.78)',
    bordo: '#242d401f',
    luce: '#fffffffa',
    ombra: '0 2px 6px #10101610, 0 10px 24px #12131924',
    pieno: '#ffffff',
    netto: '#3b3b40',
  };
  const dark = {
    fondo: 'rgba(26,27,32,0.78)',
    bordo: '#ffffff38',
    luce: '#fff8',
    ombra: '0 2px 6px #0004, 0 10px 24px #0007',
    pieno: '#1d1f24',
    netto: '#e4e4ea',
  };
  const auto = scheme === 'dark' ? dark : light;
  const block = (sel: string, t: typeof light) => `
${sel}{background-color:${t.fondo};-webkit-backdrop-filter:saturate(170%) blur(24px);backdrop-filter:saturate(170%) blur(24px);
box-shadow:inset 0 1px 1px ${t.luce},inset 0 -1px 1px #ffffff2a,0 0 0 .7px ${t.bordo},${t.ombra}}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){${sel}{background-color:${t.pieno}}}
@media (prefers-reduced-transparency:reduce){${sel}{background-color:${t.pieno};-webkit-backdrop-filter:none;backdrop-filter:none}}
@media (prefers-contrast:more){${sel}{background-color:${t.pieno};-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:0 0 0 1.5px ${t.netto},${t.ombra}}}`;
  return `${block('.bt-glass-auto', auto)}${block('.bt-glass-dark', dark)}
.bt-press{transition:transform 320ms cubic-bezier(.22,.85,.27,1.1)}
@media (prefers-reduced-motion:reduce){.bt-press{transition:none}}`;
}

function ensureCss() {
  if (typeof document === 'undefined') return;
  const css = rules();
  if (css === written) return;
  let el = document.getElementById(ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = ID;
    document.head.appendChild(el);
  }
  el.textContent = css;
  written = css;
}

/** Applica il materiale vetro a una View sul web; restituisce il ref da passare alla View. */
export function useGlass(tone: GlassTone = 'auto', press = false) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    ensureCss();
    const node = ref.current as unknown as HTMLElement | null;
    if (!node?.classList) return;
    const names = [`bt-glass-${tone}`, ...(press ? ['bt-press'] : [])];
    node.classList.add(...names);
    return () => node.classList.remove(...names);
  });
  return ref;
}

/** Superficie di riserva per iOS e Android, quasi piena (nessun vetro simulato). */
export function glassFallback(tone: GlassTone = 'auto') {
  if (Platform.OS === 'web') return null;
  const dark = tone === 'dark' || scheme === 'dark';
  return {
    backgroundColor: dark ? 'rgba(26,27,32,0.97)' : 'rgba(248,249,251,0.97)',
    borderWidth: 0.5,
    borderColor: dark ? 'rgba(255,255,255,0.22)' : palette.filetto,
  };
}
