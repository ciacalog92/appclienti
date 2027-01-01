import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { palette, scheme } from '../../theme/tokens';
import { glassFallback, useGlass } from '../glass';
import { Txt } from '../Txt';
import type { DockProps } from './model';

/**
 * Sugli schermi larghi (iPhone Duo aperto, iPad, telefono in orizzontale) la
 * barra delle schede diventa una colonna stretta di sole icone sul bordo
 * destro: i comandi stanno raggruppati in basso, sotto il pollice, e il
 * contenuto usa tutta la larghezza rimanente.
 */
export const SIDE_WIDTH = 50;
export const SIDE_MARGIN = 8;
/** Passo fra le icone e diametro del cerchio di selezione. */
const CELL = 52;
const DOT = 44;

/** Schermo largo, oppure proporzioni quasi quadrate come l'iPhone Duo aperto. */
export function isSideLayout(width: number, height: number) {
  return width >= 600 || (width >= 400 && width / Math.max(1, height) >= 0.6);
}

export function useSideDock() {
  const { width, height } = useWindowDimensions();
  return isSideLayout(width, height);
}

/**
 * Posizione della colonna. Se il sistema riserva una fascia sul solo lato destro
 * (iPhone Duo: ora, Wi-Fi), la colonna sta dentro quella fascia, sullo stesso
 * asse dell'ora, e il contenuto arriva fino al suo bordo. Altrimenti la colonna
 * si affianca al contenuto. In orizzontale i telefoni hanno margini uguali sui
 * due lati: lì non c'è nessuna fascia, c'è la fotocamera.
 */
export function useSideGeometry() {
  const side = useSideDock();
  const insets = useSafeAreaInsets();
  const clock = insets.right - insets.left >= SIDE_WIDTH;
  // L'ora sta a 48 punti dal bordo in una fascia di 84.
  const right = clock ? (insets.right * 4) / 7 - SIDE_WIDTH / 2 : SIDE_MARGIN + insets.right;
  const inset = !side ? 0 : clock ? insets.right : SIDE_WIDTH + SIDE_MARGIN * 2 + insets.right;
  return { side, clock, right, inset, height: CELL * 4 };
}

/** Spazio da lasciare a destra del contenuto quando il dock è laterale. */
export function useSideInset() {
  return useSideGeometry().inset;
}

/** Il nome compare dopo questa attesa se il dito resta fermo su un'icona. */
const HOLD_MS = 160;
/** Il nome resta visibile un attimo dopo il rilascio. */
const LINGER_MS = 180;
/** Allontanando il dito dalla colonna oltre questa distanza la scelta si annulla. */
const ESCAPE = 90;
/** Spostamento dell'icona grande per ogni casella percorsa dal dito. */
const PARALLAX = 66;
const native = Platform.OS !== 'web';

/**
 * Il dito scorre sulla colonna: il cerchio lo segue, le icone si riempiono al
 * passaggio e accanto compare il nome. Intanto la pagina sfuma e al suo posto si
 * vede l'icona grande della sezione; tornando su quella aperta ricompare la
 * pagina. La nuova sezione si apre al rilascio.
 */
export function SideDock({ items, active, select }: Omit<DockProps, 'bottom'>) {
  const insets = useSafeAreaInsets();
  const glass = useGlass();
  const { right, height, inset } = useSideGeometry();
  const max = (items.length - 1) * CELL;

  const y = useRef(new Animated.Value(Math.max(0, active) * CELL)).current;
  const lift = useRef(new Animated.Value(0)).current;
  /** Comparsa del nome e sua altezza lungo la colonna. */
  const tag = useRef(new Animated.Value(0)).current;
  const tagY = useRef(new Animated.Value(0)).current;
  /** Vale 1 mentre si scorre: la pagina lascia il posto all'icona grande. */
  const scrub = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(false);

  /** Icona sotto il dito; null quando nessuno tocca la colonna. */
  const [finger, setFinger] = useState<number | null>(null);
  /** Ultimo nome mostrato: resta durante la dissolvenza. */
  const [named, setNamed] = useState(0);
  /** Sezione aperta quando è iniziato lo scorrimento. */
  const [origin, setOrigin] = useState(active);
  const touch = useRef<{ x: number; y: number; at: number; sliding: boolean; over: number | null } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const linger = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const box = useRef({ top: 0, left: 0 });

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(setStill).catch(() => {});
    return () => { clearTimeout(hold.current); clearTimeout(linger.current); };
  }, []);

  function spring(value: Animated.Value, toValue: number, stiffness = 220, damping = 18) {
    if (still) {
      value.stopAnimation();
      value.setValue(toValue);
    } else Animated.spring(value, { toValue, damping, stiffness, mass: 0.9, useNativeDriver: native }).start();
  }
  function fade(value: Animated.Value, toValue: number, duration: number, delay = 0) {
    Animated.timing(value, { toValue, duration, delay, useNativeDriver: native }).start();
  }

  useEffect(() => {
    if (!touch.current) spring(y, Math.max(0, active) * CELL);
  }, [active]);

  function showName(i: number) {
    clearTimeout(linger.current);
    setNamed(i);
    spring(tag, 1, 320, 28);
  }
  function hideName(after = 0) {
    clearTimeout(linger.current);
    linger.current = setTimeout(() => fade(tag, 0, 200), after);
  }

  /** Sul web la posizione è già relativa alla colonna, sul telefono va ricavata. */
  function at(e: GestureResponderEvent) {
    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
    return native ? { x: pageX - box.current.left, y: pageY - box.current.top } : { x: locationX, y: locationY };
  }
  const cellAt = (py: number) => Math.min(items.length - 1, Math.max(0, Math.floor(py / CELL)));

  /** Il cerchio insegue il dito senza scatti; il nome arriva un istante dopo. */
  function follow(py: number) {
    const to = Math.min(max, Math.max(0, py - CELL / 2));
    spring(y, to, 620, 42);
    spring(tagY, to, 340, 32);
  }

  function begin() {
    const t = touch.current;
    if (!t || t.sliding) return;
    t.sliding = true;
    // Dal profilo nessuna scheda è selezionata: il cerchio nasce sotto il dito.
    if (active < 0) y.setValue(cellAt(t.at) * CELL);
    tagY.setValue(cellAt(t.at) * CELL);
    setOrigin(active);
    fade(scrub, 1, 90);
    spring(lift, 1, 300, 20);
    if (t.over !== null) showName(t.over);
  }

  function grant(e: GestureResponderEvent) {
    const p = at(e);
    const over = cellAt(p.y);
    touch.current = { x: p.x, y: p.y, at: p.y, sliding: false, over };
    setFinger(over);
    clearTimeout(hold.current);
    hold.current = setTimeout(() => {
      begin();
      if (touch.current) follow(touch.current.at);
    }, HOLD_MS);
  }

  function move(e: GestureResponderEvent) {
    const t = touch.current;
    if (!t) return;
    const p = at(e);
    t.at = p.y;
    if (!t.sliding) {
      if (Math.max(Math.abs(p.x - t.x), Math.abs(p.y - t.y)) < 6) return;
      clearTimeout(hold.current);
      begin();
    }
    const away = p.x < -ESCAPE || p.y < -ESCAPE || p.y > height + ESCAPE;
    const over = away ? null : cellAt(p.y);
    if (over === null) {
      if (t.over !== null) {
        spring(y, Math.max(0, active) * CELL);
        fade(scrub, 0, 160);
        hideName();
      }
    } else {
      if (t.over === null) fade(scrub, 1, 90);
      follow(p.y);
      if (over !== t.over) showName(over);
    }
    if (over !== t.over) {
      t.over = over;
      setFinger(over);
    }
  }

  function end(cancelled: boolean) {
    const t = touch.current;
    if (!t) return;
    touch.current = null;
    clearTimeout(hold.current);
    const chosen = cancelled ? null : t.over;
    spring(y, (chosen ?? Math.max(0, active)) * CELL);
    if (chosen !== null) spring(tagY, chosen * CELL);
    spring(lift, 0, 260, 22);
    if (t.sliding) {
      hideName(chosen === null ? 0 : LINGER_MS);
      // La pagina nuova si prepara dietro l'icona, poi affiora.
      fade(scrub, 0, 240, chosen === null ? 0 : 140);
    }
    setFinger(null);
    if (chosen !== null && chosen !== active) select(chosen);
  }

  const dark = scheme === 'dark';
  const on = dark ? '#ffdd96' : '#19191d';
  const off = dark ? '#c9cad1' : '#5d5e65';
  const lit = finger ?? active;
  const bottom = insets.bottom + 12;
  /** Curva lungo la colonna centrata sulla casella i, con distanze in caselle. */
  const around = (i: number, distance: number[], value: number[]) => y.interpolate({
    inputRange: distance.map((d) => (i + d) * CELL), outputRange: value, extrapolate: 'clamp',
  });

  return (
    <>
      {/* Mentre si scorre: la pagina sfuma e al centro passa l'icona della sezione. */}
      <Animated.View
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute', zIndex: 9, top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: palette.nero,
          opacity: origin < 0 ? scrub : Animated.multiply(scrub, around(origin, [-0.6, -0.25, 0.25, 0.6], [1, 0, 0, 1])),
        }}
      >
        {items.map(({ name, Icon }, i) => i === origin ? null : (
          <Animated.View
            key={name}
            style={{
              position: 'absolute', top: 0, left: 0, right: inset, bottom: 0,
              alignItems: 'center', justifyContent: 'center',
              opacity: around(i, [-0.55, -0.2, 0.2, 0.55], [0, 1, 1, 0]),
              transform: still ? [] : [{ translateY: around(i, [-1, 1], [PARALLAX, -PARALLAX]) }],
            }}
          >
            <Icon filled size={60} color={dark ? '#34363d' : '#dfe0e3'} />
          </Animated.View>
        ))}
      </Animated.View>

      <View
        ref={glass}
        accessibilityRole="tablist"
        accessibilityLabel="Sezioni principali"
        onLayout={() => { if (native) glass.current?.measureInWindow((left, top) => { box.current = { left, top }; }); }}
        // La colonna tiene il gesto anche quando il dito passa da un'icona all'altra.
        onStartShouldSetResponderCapture={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={grant}
        onResponderMove={move}
        onResponderRelease={() => end(false)}
        onResponderTerminate={() => end(true)}
        style={{
          position: 'absolute', zIndex: 10,
          right, bottom,
          width: SIDE_WIDTH, borderRadius: SIDE_WIDTH / 2,
          ...glassFallback(),
          // Sul web il dito che scorre qui non deve muovere la pagina né selezionare testo.
          ...(native ? null : ({ touchAction: 'none', userSelect: 'none', WebkitTouchCallout: 'none' } as object)),
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', top: (CELL - DOT) / 2, left: (SIDE_WIDTH - DOT) / 2, width: DOT, height: DOT,
            // Selezione piena, non vetro sopra vetro. Scorrendo arriva ai bordi della colonna.
            borderRadius: DOT / 2,
            opacity: lit >= 0 ? 1 : 0,
            backgroundColor: dark ? '#3a3c44' : '#e6e7ea',
            transform: [{ translateY: y }, { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, SIDE_WIDTH / DOT] }) }],
          }}
        />
        {items.map(({ name, title, Icon }, i) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={title}
            // Forma aria: vale anche sul web, dove accessibilityState viene ignorato.
            aria-selected={i === active}
            // Dito e mouse passano dalla colonna. Qui arrivano tastiera e tecnologie assistive.
            onPress={() => { if (i !== active) select(i); }}
            onHoverIn={() => { if (!touch.current) { tagY.setValue(i * CELL); showName(i); } }}
            onHoverOut={() => { if (!touch.current) hideName(); }}
            style={{ width: SIDE_WIDTH, height: CELL, alignItems: 'center', justifyContent: 'center', borderRadius: SIDE_WIDTH / 2 }}
          >
            <Icon size={24} color={off} />
            {/* L'icona piena affiora man mano che il cerchio si avvicina. */}
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center',
                opacity: lit >= 0 ? around(i, [-0.9, -0.15, 0.15, 0.9], [0, 1, 1, 0]) : 0,
              }}
            >
              <Icon filled size={24} color={on} />
            </Animated.View>
          </Pressable>
        ))}
      </View>

      {/* Il nome sta accanto alla colonna, non sopra: così il dito non lo copre. */}
      <Animated.View
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute', zIndex: 11,
          right: right + SIDE_WIDTH + 8,
          bottom: bottom + height - CELL,
          height: CELL, justifyContent: 'center',
          opacity: tag,
          transform: [
            { translateY: tagY },
            { scale: tag.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }) },
          ],
          transformOrigin: 'right center',
        }}
      >
        <View style={{
          paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999,
          backgroundColor: dark ? '#f4f4f6' : '#19191b', boxShadow: '0 2px 8px #0000001f',
        }}>
          <Txt weight="600" numberOfLines={1} maxFontSizeMultiplier={1.5} style={{ fontSize: 15, lineHeight: 20, color: dark ? '#19191b' : '#ffffff' }}>
            {items[named]?.title}
          </Txt>
        </View>
      </Animated.View>
    </>
  );
}
