import { Platform, View } from 'react-native';
import { scheme } from '../../theme/tokens';
import { SIDE_WIDTH, useSideGeometry } from './SideDock';

/**
 * Fotocamera, ora, batteria e Wi-Fi su iPhone Duo aperto stanno fra 26 e 158
 * punti dall'alto. Con una chiamata, la musica o una registrazione in corso la
 * fotocamera si allunga e tutto scende fino a 199 (misure da schermate reali).
 */
const TOP = 14;
const BOTTOM = 208;
/** Altezza minima delle testate nere che iniziano sotto la barra del marchio (64). */
export const CLOCK_HEADER = BOTTOM + 16 - 64;

/**
 * Su iPhone Duo l'ora di sistema sta sopra la pagina, nella fascia di destra.
 * Il suo colore segue il tema del telefono e una web app non può cambiarlo: iOS
 * lo fissa quando l'app viene aggiunta alla schermata Home. La testata nera
 * arriva fino al bordo, quindi dietro l'ora serve una base del colore giusto:
 * una capsula gemella del dock.
 */
export function ClockPlate({ systemDark }: { systemDark: boolean }) {
  const { clock, right } = useSideGeometry();
  // Nell'app nativa la barra di stato è sempre chiara (vedi StatusBar in _layout).
  const whiteText = Platform.OS !== 'web' || systemDark;
  if (!clock || (whiteText && scheme === 'dark')) return null;
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={{
        position: 'absolute', zIndex: 30, top: TOP, height: BOTTOM - TOP,
        right: right - 3, width: SIDE_WIDTH + 6, borderRadius: SIDE_WIDTH / 2 + 3,
        backgroundColor: whiteText ? '#1a1b20' : '#f8f9fb',
        boxShadow: `inset 0 1px 1px ${whiteText ? '#fff4' : '#fff'}, 0 0 0 0.7px ${whiteText ? '#ffffff38' : '#242d401f'}`,
      }}
    />
  );
}
