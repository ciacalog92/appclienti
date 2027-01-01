import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheme } from '../../theme/tokens';
import { glassFallback, useGlass } from '../glass';
import { Txt } from '../Txt';
import type { DockProps } from './model';

/**
 * Sugli schermi larghi (iPhone Duo aperto, iPad, telefono in orizzontale) la
 * barra delle schede diventa una colonna stretta di sole icone sul bordo
 * destro: i comandi stanno raggruppati in basso, sotto il pollice, e il
 * contenuto usa tutta la larghezza rimanente.
 */
export const SIDE_WIDTH = 56;
export const SIDE_MARGIN = 8;
const CELL = 48;
const PAD = 4;

/** Schermo largo, oppure proporzioni quasi quadrate come l'iPhone Duo aperto. */
export function isSideLayout(width: number, height: number) {
  return width >= 600 || (width >= 400 && width / Math.max(1, height) >= 0.6);
}

export function useSideDock() {
  const { width, height } = useWindowDimensions();
  return isSideLayout(width, height);
}

/**
 * Posizione della colonna. Se il sistema riserva già una fascia sul lato destro
 * (iPhone Duo: ora, Wi-Fi), la colonna sta dentro quella fascia e il contenuto
 * arriva fino al suo bordo. Altrimenti la colonna si affianca al contenuto.
 */
export function useSideGeometry() {
  const side = useSideDock();
  const insets = useSafeAreaInsets();
  const inRail = insets.right >= SIDE_WIDTH;
  const right = inRail ? (insets.right - SIDE_WIDTH) / 2 : SIDE_MARGIN + insets.right;
  const inset = !side ? 0 : inRail ? insets.right : SIDE_WIDTH + SIDE_MARGIN * 2 + insets.right;
  return { side, right, inset, height: CELL * 4 + PAD * 2 };
}

/** Spazio da lasciare a destra del contenuto quando il dock è laterale. */
export function useSideInset() {
  return useSideGeometry().inset;
}

/** Il nome compare dopo questa attesa se il dito resta fermo su un'icona. */
const HOLD_MS = 160;
/** Il nome resta visibile un attimo dopo il rilascio, così si fa in tempo a leggerlo. */
const LINGER_MS = 420;
/** Allontanando il dito dalla colonna oltre questa distanza la scelta si annulla. */
const ESCAPE = 90;
const native = Platform.OS !== 'web';

/**
 * Il dito scorre sulla colonna: il cerchio lo segue, l'icona sotto si ingrandisce
 * e accanto compare il nome della pagina. La pagina si apre al rilascio.
 */
export function SideDock({ items, active, select }: Omit<DockProps, 'bottom'>) {
  const insets = useSafeAreaInsets();
  const glass = useGlass();
  const tagGlass = useGlass();
  const { right, height } = useSideGeometry();
  const max = (items.length - 1) * CELL;

  const y = useRef(new Animated.Value(Math.max(0, active) * CELL)).current;
  const lift = useRef(new Animated.Value(0)).current;
  /** Comparsa del nome e sua altezza lungo la colonna. */
  const tag = useRef(new Animated.Value(0)).current;
  const tagY = useRef(new Animated.Value(0)).current;
  const still = useRef(false);

  /** Icona sotto il dito; null quando nessuno tocca la colonna. */
  const [finger, setFinger] = useState<number | null>(null);
  /** Ultimo nome mostrato: resta durante la dissolvenza. */
  const [named, setNamed] = useState(0);
  const touch = useRef<{ x: number; y: number; at: number; sliding: boolean; over: number | null } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const linger = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const box = useRef({ top: 0, left: 0 });

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { still.current = v; }).catch(() => {});
    return () => { clearTimeout(hold.current); clearTimeout(linger.current); };
  }, []);

  function spring(value: Animated.Value, toValue: number, stiffness = 220, damping = 18) {
    if (still.current) {
      value.stopAnimation();
      value.setValue(toValue);
    } else Animated.spring(value, { toValue, damping, stiffness, mass: 0.9, useNativeDriver: native }).start();
  }

  useEffect(() => {
    if (!touch.current) spring(y, Math.max(0, active) * CELL);
  }, [active]);

  function showName(i: number) {
    clearTimeout(linger.current);
    setNamed(i);
    spring(tag, 1, 320, 26);
  }
  function hideName(after = 0) {
    clearTimeout(linger.current);
    linger.current = setTimeout(() => {
      if (still.current) tag.setValue(0);
      else Animated.timing(tag, { toValue: 0, duration: 160, useNativeDriver: native }).start();
    }, after);
  }

  /** Sul web la posizione è già relativa alla colonna, sul telefono va ricavata. */
  function at(e: GestureResponderEvent) {
    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
    return native ? { x: pageX - box.current.left, y: pageY - box.current.top } : { x: locationX, y: locationY };
  }
  const cellAt = (py: number) => Math.min(items.length - 1, Math.max(0, Math.floor((py - PAD) / CELL)));

  /** Il cerchio insegue il dito senza scatti e si ferma agli estremi. */
  function follow(py: number) {
    const to = Math.min(max, Math.max(0, py - PAD - CELL / 2));
    spring(y, to, 620, 42);
    spring(tagY, to, 620, 42);
  }

  function begin() {
    const t = touch.current;
    if (!t || t.sliding) return;
    t.sliding = true;
    // Dal profilo nessuna scheda è selezionata: il cerchio nasce sotto il dito.
    if (active < 0) y.setValue(cellAt(t.at) * CELL);
    spring(lift, 1, 300, 20);
    tagY.setValue(cellAt(t.at) * CELL);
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
        hideName();
      }
    } else {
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
    if (t.sliding) hideName(chosen === null ? 0 : LINGER_MS);
    setFinger(null);
    if (chosen !== null && chosen !== active) select(chosen);
  }

  const dark = scheme === 'dark';
  const on = dark ? '#ffdd96' : '#19191d';
  const off = dark ? '#e4e4ea' : '#53545b';
  const lit = finger ?? active;
  const bottom = insets.bottom + 12;

  return (
    <>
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
          width: SIDE_WIDTH, padding: PAD, borderRadius: SIDE_WIDTH / 2,
          ...glassFallback(),
          // Sul web il dito che scorre qui non deve muovere la pagina né selezionare testo.
          ...(native ? null : ({ touchAction: 'none', userSelect: 'none', WebkitTouchCallout: 'none' } as object)),
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', top: PAD, left: PAD, width: CELL, height: CELL,
            // Cerchio concentrico con la colonna; selezione piena, non vetro sopra vetro.
            borderRadius: CELL / 2,
            opacity: lit >= 0 ? 1 : 0,
            backgroundColor: dark ? '#37383f' : '#ffffff',
            boxShadow: dark ? '0 0 0 0.7px #ffffff38, 0 3px 8px #0005' : '0 0 0 0.7px #242d401f, 0 3px 8px #242b4017',
            transform: [{ translateY: y }, { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.2] }) }],
          }}
        />
        {items.map(({ name, title, Icon }, i) => {
          // L'ingrandimento passa da un'icona all'altra seguendo il dito.
          const near = y.interpolate({
            inputRange: [(i - 1) * CELL, i * CELL, (i + 1) * CELL], outputRange: [0, 0.2, 0], extrapolate: 'clamp',
          });
          return (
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
              style={{ width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center', borderRadius: CELL / 2 }}
            >
              <Animated.View pointerEvents="none" style={{ transform: [{ scale: Animated.add(1, Animated.multiply(lift, near)) }] }}>
                <Icon size={24} color={i === lit ? on : off} />
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
      {/* Il nome sta accanto alla colonna, non sopra: così il dito non lo copre. */}
      <Animated.View
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute', zIndex: 11,
          right: right + SIDE_WIDTH + 12,
          bottom: bottom + height - PAD - CELL,
          height: CELL, justifyContent: 'center',
          opacity: tag,
          transform: [
            { translateY: tagY },
            { translateX: tag.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
            { scale: tag.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
          ],
          transformOrigin: 'right center',
        }}
      >
        <View ref={tagGlass} style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, ...glassFallback() }}>
          <Txt weight="600" numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ fontSize: 17, lineHeight: 22, color: dark ? '#f6f6f8' : '#19191d' }}>
            {items[named]?.title}
          </Txt>
        </View>
      </Animated.View>
    </>
  );
}
