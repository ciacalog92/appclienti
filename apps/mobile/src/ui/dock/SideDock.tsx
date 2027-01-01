import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheme } from '../../theme/tokens';
import { Txt } from '../Txt';
import { glassFallback, useGlass } from '../glass';
import type { DockProps } from './model';

/**
 * Sugli schermi larghi (iPhone aperto, iPad) la barra delle schede diventa una
 * colonna in vetro sul lato destro, come la barra laterale di iPadOS: il
 * contenuto resta libero al centro e i comandi stanno sotto il pollice destro.
 */
export const SIDE_BREAKPOINT = 600;
export const SIDE_WIDTH = 84;
export const SIDE_MARGIN = 12;
const CELL = 68;
const PAD = 6;

export function useSideDock() {
  const { width } = useWindowDimensions();
  return width >= SIDE_BREAKPOINT;
}

/** Spazio da lasciare a destra del contenuto quando il dock è laterale. */
export function useSideInset() {
  const side = useSideDock();
  const insets = useSafeAreaInsets();
  return side ? SIDE_WIDTH + SIDE_MARGIN * 2 + insets.right : 0;
}

export function SideDock({ items, active, select }: Omit<DockProps, 'bottom'>) {
  const insets = useSafeAreaInsets();
  const glass = useGlass();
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
      pointerEvents="box-none"
      style={{
        position: 'absolute', zIndex: 10, top: insets.top, bottom: insets.bottom,
        right: SIDE_MARGIN + insets.right, width: SIDE_WIDTH, justifyContent: 'center',
      }}
    >
      <View
        ref={glass}
        accessibilityRole="tablist"
        accessibilityLabel="Sezioni principali"
        style={{ padding: PAD, borderRadius: SIDE_WIDTH / 2, ...glassFallback() }}
      >
        {active >= 0 ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute', left: PAD, right: PAD, top: PAD, height: CELL,
              // Angoli concentrici con la colonna.
              borderRadius: SIDE_WIDTH / 2 - PAD,
              // Selezione piena, non un secondo vetro sopra il vetro.
              backgroundColor: dark ? '#37383f' : '#ffffff',
              boxShadow: dark ? '0 0 0 0.7px #ffffff38, 0 4px 10px #0005' : '0 0 0 0.7px #242d401f, 0 4px 10px #242b4017',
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
              onPress={() => { if (!selected) select(i); }}
              style={({ pressed }) => ({
                height: CELL, alignItems: 'center', justifyContent: 'center', gap: 3,
                borderRadius: SIDE_WIDTH / 2 - PAD,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              })}
            >
              <Icon size={24} color={selected ? on : off} />
              <Txt
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
                weight={selected ? '700' : '500'}
                style={{ fontSize: 11, lineHeight: 14, color: selected ? on : off }}
              >
                {title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
