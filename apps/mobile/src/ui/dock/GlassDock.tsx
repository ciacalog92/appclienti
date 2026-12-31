import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, LayoutAnimation, PanResponder, Pressable, StyleSheet,
  useWindowDimensions, View, type PanResponderGestureState,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { scheme } from '../../theme/tokens';
import { Txt } from '../Txt';
import { useDockSize } from './DockScroll';
import { useLensPress } from './useLensPress';
import { axisFor, dockWidth, edge, lensStretch, tabPosition, toggleWidth, type DockProps } from './model';

function animateResize() {
  LayoutAnimation.configureNext({
    duration: 360,
    update: { type: 'spring', springDamping: 0.88 },
    create: { type: 'easeOut', property: 'opacity', duration: 160, delay: 100 },
    delete: { type: 'easeOut', property: 'opacity', duration: 110 },
  });
}

function LensRim({ width, height }: { width: number; height: number }) {
  const shape = { x: 0.6, y: 0.6, width: width - 1.2, height: height - 1.2, rx: (height - 1.2) / 2 };
  return (
    <Svg accessible={false} width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="glass" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.88} />
          <Stop offset="0.09" stopColor="#555a70" stopOpacity={0.14} />
          <Stop offset="0.25" stopColor="#555a70" stopOpacity={0} />
          <Stop offset="0.84" stopColor="#ffffff" stopOpacity={0} />
          <Stop offset="0.96" stopColor="#a4b4d2" stopOpacity={0.12} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={0.75} />
        </LinearGradient>
        <LinearGradient id="rim" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor="#ffba7d" stopOpacity={0.45} />
          <Stop offset="0.06" stopColor="#ffba7d" stopOpacity={0} />
          <Stop offset="0.94" stopColor="#74bdff" stopOpacity={0} />
          <Stop offset="1" stopColor="#74bdff" stopOpacity={0.45} />
        </LinearGradient>
      </Defs>
      <Rect {...shape} fill="url(#glass)" stroke="#ffffff" strokeOpacity={0.72} />
      <Rect {...shape} fill="url(#rim)" />
    </Svg>
  );
}

export function GlassDock({ items, active, select, bottom }: DockProps) {
  const { width, fontScale } = useWindowDimensions();
  const [preview, setPreview] = useState<number | null>(null);
  const [reduce, setReduce] = useState(true);
  const position = useRef(new Animated.Value(Math.max(0, active))).current;
  const lift = useRef(new Animated.Value(0)).current;
  const axis = useRef<ReturnType<typeof axisFor>>(null);
  const [small, collapse] = useDockSize(axis, reduce ? undefined : animateResize);
  const size = dockWidth(width, items.length, small);
  const cell = (size - edge * 2 - toggleWidth) / items.length;
  const height = small ? 44 : 60;
  const stretch = lensStretch(width, size, cell, small);
  const { pressed, raise, release, cancel } = useLensPress();
  const held = useRef<number | null>(null);
  const current = preview ?? pressed ?? active;
  const raised = preview !== null || pressed !== null;
  const dark = scheme === 'dark';
  const ink = dark ? '#e4e4ea' : '#53545b';
  const selected = dark ? '#ffdd96' : '#19191d';
  const dragging = preview !== null;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (alive) setReduce(enabled); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { alive = false; sub.remove(); };
  }, []);

  useEffect(() => {
    if (dragging || current < 0) return;
    if (reduce) position.setValue(current);
    else Animated.spring(position, { toValue: current, stiffness: 310, damping: 27, mass: 0.9, useNativeDriver: true }).start();
  }, [current, dragging, reduce, position]);

  useEffect(() => {
    if (reduce) lift.setValue(0);
    else Animated.spring(lift, { toValue: raised ? 1 : 0, stiffness: raised ? 490 : 360, damping: raised ? 34 : 26, useNativeDriver: true }).start();
  }, [raised, reduce, lift]);

  // I tocchi brevi restano ai Pressable, la pista prende in carico solo i trascinamenti.
  const pan = useMemo(() => {
    const finger = (x: number) => tabPosition(x - (width - size) / 2 - edge, cell * items.length, items.length);
    const move = (g: PanResponderGestureState) => {
      if (axis.current !== 'x') return;
      const pos = finger(g.moveX);
      position.setValue(pos);
      setPreview(Math.round(pos));
    };
    const reset = () => { axis.current = null; setPreview(null); };
    let initialDy = 0;
    return PanResponder.create({
      // PanResponder azzera dx e dy prima di onPanResponderGrant.
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (g.numberActiveTouches !== 1) return false;
        axis.current = axisFor(g.dx, g.dy);
        initialDy = g.dy;
        return !!axis.current;
      },
      onPanResponderGrant: (_, g) => {
        held.current = null;
        cancel();
        move(g);
      },
      onPanResponderMove: (_, g) => {
        if (g.numberActiveTouches !== 1) return reset();
        move(g);
      },
      onPanResponderRelease: (e, g) => {
        const dy = g.dy + initialDy;
        const direction = axis.current;
        reset();
        if (direction === 'y' && Math.abs(dy) >= 24) collapse(dy > 0);
        if (direction === 'x' && Math.abs(dy) < 84) {
          const index = Math.round(finger(e.nativeEvent.pageX));
          release(index);
          select(index);
        }
      },
      onPanResponderTerminate: reset,
    });
  }, [width, size, cell, items.length, position, select, collapse, cancel, release]);

  return (
    <View style={[styles.shell, {
      width: size, bottom, left: (width - size) / 2,
      backgroundColor: dark ? 'rgba(26,27,32,0.96)' : 'rgba(248,249,251,0.96)',
    }]}>
      <View accessibilityRole="tablist" style={styles.track} {...pan.panHandlers}>
        {items.map(({ name, title, Icon }, i) => (
          <Pressable key={name}
            onPressIn={() => { held.current = i; raise(i); }}
            onPressOut={() => {
              // Su un tocco breve Pressable può consegnare pressOut dopo press.
              if (held.current === i) { held.current = null; cancel(); }
            }}
            onPress={() => { held.current = null; release(i); if (i !== active) select(i); }}
            accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: i === active }}
            style={[styles.button, { width: cell, height, paddingBottom: small ? 0 : 17 }]}>
            <Icon size={23} color={ink} />
          </Pressable>
        ))}
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.lens, {
            width: cell, height, opacity: current < 0 ? 0 : 1,
            transform: [
              { translateX: Animated.multiply(position, cell) },
              { translateY: Animated.multiply(lift, -3) },
              { scaleX: lift.interpolate({ inputRange: [0, 1], outputRange: [1, stretch.x] }) },
              { scaleY: lift.interpolate({ inputRange: [0, 1], outputRange: [1, stretch.y] }) },
            ],
          }]}>
          <View style={[styles.clip, { backgroundColor: dark ? '#38393f' : '#fcfcfe' }]}>
            {/* La copia scorre in senso inverso. La lente ingrandisce solo la zona sotto il dito. */}
            <Animated.View style={{
              flexDirection: 'row', width: cell * items.length,
              transform: [{ translateX: Animated.multiply(position, -cell) }],
            }}>
              {items.map(({ name, Icon }) => (
                <View key={name} style={[styles.button, { width: cell, height, paddingBottom: small ? 0 : 17 }]}>
                  <Icon size={25} color={selected} />
                </View>
              ))}
            </Animated.View>
            <LensRim width={cell} height={height} />
          </View>
        </Animated.View>
        {!small && (
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={styles.labels}>
            {items.map(({ name, title }, i) => (
              <Txt key={name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}
                weight={i === current ? '700' : '500'} maxFontSizeMultiplier={1.2} align="center"
                style={{ color: i === current ? selected : ink, width: cell,
                  fontSize: cell < 76 || fontScale > 1.15 ? 11 : 12, lineHeight: 16 }}>
                {title}
              </Txt>
            ))}
          </View>
        )}
      </View>
      <Pressable onPress={() => collapse(!small)} accessibilityRole="button"
        accessibilityLabel={small ? 'Espandi dock' : 'Riduci dock'} accessibilityState={{ expanded: !small }}
        style={[styles.button, { width: toggleWidth }]}>
        <View style={[styles.divider, { backgroundColor: dark ? '#ffffff40' : '#242d4030' }]} />
        <Svg accessible={false} width={20} height={20} viewBox="0 0 24 24">
          <Path d={small ? 'M5.5 15 12 8.5 18.5 15' : 'M5.5 9 12 15.5 18.5 9'}
            fill="none" stroke={ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: 'absolute', zIndex: 10, padding: edge, flexDirection: 'row', borderRadius: 60,
    boxShadow: '0 0 0 0.7px rgba(87,91,105,0.26), 0 6px 20px rgba(0,0,0,0.18)',
  },
  track: { flexDirection: 'row' },
  button: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  lens: {
    position: 'absolute', left: 0, top: 0, borderRadius: 60,
    boxShadow: '0 0 0 0.7px rgba(87,91,105,0.22), 0 5px 10px rgba(23,26,38,0.18)',
  },
  clip: { flex: 1, borderRadius: 60, overflow: 'hidden' },
  labels: { position: 'absolute', left: 0, bottom: 10, flexDirection: 'row' },
  divider: { position: 'absolute', left: 0, height: 21, width: 1 },
});
