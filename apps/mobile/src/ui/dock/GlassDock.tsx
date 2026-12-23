import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, LayoutAnimation, PanResponder, Pressable, StyleSheet,
  useWindowDimensions, View, type PanResponderGestureState,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { brand } from '../../theme/tokens';
import { Txt } from '../Txt';
import { useDockSize } from './DockScroll';
import { axisFor, dockWidth, edge, tabPosition, toggleWidth, type DockProps } from './model';

function animateResize() {
  LayoutAnimation.configureNext({
    duration: 360,
    update: { type: 'spring', springDamping: 0.88 },
    create: { type: 'easeOut', property: 'opacity', duration: 160, delay: 100 },
    delete: { type: 'easeOut', property: 'opacity', duration: 110 },
  });
}

function Lens({ width, height }: { width: number; height: number }) {
  return (
    <Svg accessible={false} width={width} height={height}>
      <Defs>
        <LinearGradient id="glass" x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor="#fff8d8" stopOpacity={0.45} />
          <Stop offset="0.43" stopColor="#f8e4c3" stopOpacity={0.13} />
          <Stop offset="0.72" stopColor="#edc279" stopOpacity={0.17} />
          <Stop offset="1" stopColor="#ffd994" stopOpacity={0.4} />
        </LinearGradient>
        <LinearGradient id="rim" x1="0" y1="0" x2="0.15" y2="1">
          <Stop offset="0" stopColor="#fffae8" />
          <Stop offset="0.48" stopColor="#fff" stopOpacity={0.2} />
          <Stop offset="1" stopColor="#ffdd9e" stopOpacity={0.9} />
        </LinearGradient>
      </Defs>
      <Rect x={0.7} y={0.7} width={width - 1.4} height={height - 1.4} rx={(height - 1.4) / 2}
        fill="url(#glass)" stroke="url(#rim)" strokeWidth={1.3} />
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
  const current = preview ?? active;
  const dragging = preview !== null;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (alive) setReduce(enabled); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { alive = false; sub.remove(); };
  }, []);

  useEffect(() => {
    if (dragging || active < 0) return;
    if (reduce) position.setValue(active);
    else Animated.spring(position, { toValue: active, stiffness: 310, damping: 27, mass: 0.9, useNativeDriver: true }).start();
  }, [active, dragging, reduce, position]);

  useEffect(() => {
    if (reduce) lift.setValue(0);
    else Animated.spring(lift, { toValue: dragging ? 1 : 0, stiffness: 370, damping: 23, useNativeDriver: true }).start();
  }, [dragging, reduce, lift]);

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
      onPanResponderGrant: (_, g) => move(g),
      onPanResponderMove: (_, g) => {
        if (g.numberActiveTouches !== 1) return reset();
        move(g);
      },
      onPanResponderRelease: (e, g) => {
        const dy = g.dy + initialDy;
        if (axis.current === 'y' && Math.abs(dy) >= 24) collapse(dy > 0);
        if (axis.current === 'x' && Math.abs(dy) < 84) select(Math.round(finger(e.nativeEvent.pageX)));
        reset();
      },
      onPanResponderTerminate: reset,
    });
  }, [width, size, cell, items.length, position, select, collapse]);

  return (
    <View style={[styles.shell, { width: size, bottom, left: (width - size) / 2 }]}>
      <View accessibilityRole="tablist" style={styles.track} {...pan.panHandlers}>
        <Animated.View pointerEvents="none" style={{
          position: 'absolute', opacity: current < 0 ? 0 : 1,
          transform: [
            { translateX: Animated.multiply(position, cell) },
            { translateY: Animated.multiply(lift, -3) },
            { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.11] }) },
          ],
        }}>
          <Lens width={cell} height={height} />
        </Animated.View>
        {items.map(({ name, title, Icon }, i) => {
          const lit = i === current;
          const color = lit ? brand.oroChiaro : '#f0f0f4';
          return (
            <Pressable key={name} onPress={() => select(i)} accessibilityRole="tab"
              accessibilityLabel={title} accessibilityState={{ selected: i === active }}
              style={[styles.button, { width: cell, height }]}>
              <Icon size={lit ? 25 : 23} color={color} />
              {!small && (
                <Txt numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}
                  weight={lit ? '700' : '500'} maxFontSizeMultiplier={1.2}
                  style={{ color, fontSize: cell < 76 || fontScale > 1.15 ? 11 : 12, lineHeight: 16 }}>
                  {title}
                </Txt>
              )}
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={() => collapse(!small)} accessibilityRole="button"
        accessibilityLabel={small ? 'Espandi dock' : 'Riduci dock'} accessibilityState={{ expanded: !small }}
        style={[styles.button, { width: toggleWidth }]}>
        <View style={styles.divider} />
        <Svg accessible={false} width={20} height={20} viewBox="0 0 24 24">
          <Path d={small ? 'M5.5 15 12 8.5 18.5 15' : 'M5.5 9 12 15.5 18.5 9'}
            fill="none" stroke="#f0f0f4" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: 'absolute', zIndex: 10, padding: edge, flexDirection: 'row', borderRadius: 60,
    backgroundColor: 'rgba(24,25,30,0.96)', boxShadow: '0 6px 20px rgba(0,0,0,0.24)',
  },
  track: { flexDirection: 'row' },
  button: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  divider: { position: 'absolute', left: 0, height: 21, width: 1, backgroundColor: '#ffffff40' },
});
