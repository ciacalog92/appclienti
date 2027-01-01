import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheme } from '../../theme/tokens';
import { glassFallback, useGlass } from '../glass';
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

export function SideDock({ items, active, select }: Omit<DockProps, 'bottom'>) {
  const insets = useSafeAreaInsets();
  const glass = useGlass();
  const { right } = useSideGeometry();
  const y = useRef(new Animated.Value(Math.max(0, active) * CELL)).current;
  const still = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { still.current = v; }).catch(() => {});
  }, []);

  useEffect(() => {
    const to = Math.max(0, active) * CELL;
    if (still.current) y.setValue(to);
    else Animated.spring(y, { toValue: to, damping: 18, stiffness: 220, mass: 0.9, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [active, y]);

  const dark = scheme === 'dark';
  const on = dark ? '#ffdd96' : '#19191d';
  const off = dark ? '#e4e4ea' : '#53545b';

  return (
    <View
      ref={glass}
      accessibilityRole="tablist"
      accessibilityLabel="Sezioni principali"
      style={{
        position: 'absolute', zIndex: 10,
        right, bottom: insets.bottom + 12,
        width: SIDE_WIDTH, padding: PAD, borderRadius: SIDE_WIDTH / 2,
        ...glassFallback(),
      }}
    >
      {active >= 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', top: PAD, left: PAD, width: CELL, height: CELL,
            // Cerchio concentrico con la colonna; selezione piena, non vetro sopra vetro.
            borderRadius: CELL / 2,
            backgroundColor: dark ? '#37383f' : '#ffffff',
            boxShadow: dark ? '0 0 0 0.7px #ffffff38, 0 3px 8px #0005' : '0 0 0 0.7px #242d401f, 0 3px 8px #242b4017',
            transform: [{ translateY: y }],
          }}
        />
      ) : null}
      {items.map(({ name, title, Icon }, i) => {
        const selected = i === active;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={title}
            accessibilityState={{ selected }}
            // Sul web il nome compare al passaggio del puntatore.
            {...(Platform.OS === 'web' ? ({ title } as object) : null)}
            onPress={() => { if (!selected) select(i); }}
            style={({ pressed }) => ({
              width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center',
              borderRadius: CELL / 2, transform: [{ scale: pressed ? 0.9 : 1 }],
            })}
          >
            <Icon size={24} color={selected ? on : off} />
          </Pressable>
        );
      })}
    </View>
  );
}
