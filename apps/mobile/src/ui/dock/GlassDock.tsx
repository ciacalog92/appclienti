import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { scheme } from '../../theme/tokens';
import { Txt } from '../Txt';
import { dockGeometry, DOCK_HEIGHT, ICON_Y, labelSize, LABEL_Y, LENS_HEIGHT, lensTarget, PILL_HEIGHT, SWELL, tabAt, ZOOM, type DockProps } from './model';

const ICON = 25;
const ESCAPE = 96;

/** Una scheda disegnata attorno al proprio centro, a riposo o ingrandita nella lente. */
function Tab({ Icon, title, color, weight, zoom, height, size }: {
  Icon: DockProps['items'][number]['Icon']; title: string; color: string; weight: '500' | '600'; zoom: number; height: number; size: number;
}) {
  const y = (v: number) => (v - DOCK_HEIGHT / 2) * zoom + height / 2;
  return (
    <>
      <View style={[styles.centred, { top: y(ICON_Y) - (ICON * zoom) / 2 }]}><Icon size={ICON * zoom} color={color} /></View>
      <View style={[styles.centred, { top: y(LABEL_Y) - 8 * zoom }]}>
        <Txt weight={weight} numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ color, fontSize: size * zoom, lineHeight: 16 * zoom }}>{title}</Txt>
      </View>
    </>
  );
}

/** Barra delle schede sempre ferma in basso, con la lente che segue il dito. */
export function GlassDock({ items, active, select, bottom }: DockProps) {
  const { width } = useWindowDimensions();
  const { senior } = useTheme();
  const g = useMemo(() => dockGeometry(width, items.length), [width, items.length]);
  const x = useRef(new Animated.Value(g.centre(Math.max(0, active)))).current;
  const lift = useRef(new Animated.Value(0)).current;
  const touching = useRef(false);
  const [reduce, setReduce] = useState(true);
  const dark = scheme === 'dark';
  const ink = dark ? '#ececf1' : '#232327';
  const selected = dark ? '#ffdd96' : '#19191d';
  const label = labelSize(g, senior);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);

  const pan = useMemo(() => {
    const left = (width - g.width) / 2;
    const glide = (toValue: number, stiffness = 330, damping = 30) => {
      if (reduce) x.setValue(toValue);
      else Animated.spring(x, { toValue, stiffness, damping, mass: 1, useNativeDriver: true }).start();
    };
    const raise = (toValue: number, delay = 0) => {
      if (reduce) return;
      Animated.sequence([
        Animated.delay(delay),
        Animated.spring(lift, { toValue, stiffness: toValue ? 420 : 300, damping: 28, mass: 1, useNativeDriver: true }),
      ]).start();
    };
    const back = () => {
      touching.current = false;
      if (active >= 0) glide(g.centre(active));
      raise(0);
    };
    return {
      glide,
      handlers: PanResponder.create({
        onStartShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          touching.current = true;
          glide(g.centre(tabAt(e.nativeEvent.pageX - left, g)));
          raise(1);
        },
        onPanResponderMove: (_, s) => {
          if (Math.abs(s.dx) < 5) return;
          const at = s.moveX - left;
          glide(reduce ? g.centre(tabAt(at, g)) : lensTarget(at, g), 1100, 58);
        },
        onPanResponderRelease: (e, s) => {
          if (Math.abs(s.dy) > ESCAPE) return back();
          touching.current = false;
          const i = tabAt(e.nativeEvent.pageX - left, g);
          glide(g.centre(i));
          raise(0, 170);
          if (i !== active) select(i);
        },
        onPanResponderTerminate: back,
      }).panHandlers,
    };
  }, [width, g, reduce, active, select, x, lift]);

  useEffect(() => {
    if (!touching.current && active >= 0) pan.glide(g.centre(active));
  }, [active, g]);

  const grow = (from: number, to: number) => lift.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <Animated.View
      accessibilityRole="tablist"
      {...pan.handlers}
      style={[styles.shell, {
        width: g.width, bottom, left: (width - g.width) / 2,
        backgroundColor: dark ? 'rgba(30,31,36,0.96)' : 'rgba(250,250,251,0.96)',
        transform: [{ scale: grow(1, 1 + SWELL) }],
      }]}
    >
      <Animated.View pointerEvents="none" style={[styles.pill, {
        width: g.pill, backgroundColor: dark ? 'rgba(255,255,255,0.15)' : 'rgba(40,37,32,0.095)',
        opacity: active < 0 ? 0 : lift.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' }),
        transform: [{ translateX: Animated.add(x, -g.pill / 2) }],
      }]} />
      {items.map(({ name, title, Icon }, i) => (
        <Pressable
          key={name} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: i === active }}
          onPress={() => { if (i !== active) select(i); }}
          style={{ position: 'absolute', top: 0, height: DOCK_HEIGHT, width: g.pitch, left: g.centre(i) - g.pitch / 2 }}
        >
          <Tab Icon={Icon} title={title} color={i === active ? selected : ink} weight={i === active ? '600' : '500'} zoom={1} height={DOCK_HEIGHT} size={label} />
        </Pressable>
      ))}
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[styles.lens, {
          width: g.lens, backgroundColor: dark ? '#34353c' : '#ffffff',
          opacity: lift.interpolate({ inputRange: [0.04, 0.5], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [
            { translateX: Animated.add(x, -g.lens / 2) },
            { scaleX: grow(g.pill / g.lens, 1) }, { scaleY: grow(PILL_HEIGHT / LENS_HEIGHT, 1) },
          ],
        }]}>
        {/* La copia ingrandita resta ancorata alle schede: scorre al contrario della lente. */}
        <Animated.View style={{ width: g.width, height: LENS_HEIGHT, transform: [{ translateX: Animated.subtract(g.lens / 2, x) }] }}>
          {items.map(({ name, title, Icon }, i) => (
            <View key={name} style={{ position: 'absolute', top: 0, height: LENS_HEIGHT, width: g.pitch * ZOOM, left: g.centre(i) - (g.pitch * ZOOM) / 2 }}>
              <Tab Icon={Icon} title={title} color={selected} weight="600" zoom={ZOOM} height={LENS_HEIGHT} size={label} />
            </View>
          ))}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: 'absolute', zIndex: 10, height: DOCK_HEIGHT, borderRadius: DOCK_HEIGHT / 2,
    boxShadow: '0 0 0 0.7px rgba(87,91,105,0.26), 0 8px 22px rgba(18,19,25,0.16)',
  },
  centred: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: { position: 'absolute', left: 0, top: (DOCK_HEIGHT - PILL_HEIGHT) / 2, height: PILL_HEIGHT, borderRadius: PILL_HEIGHT / 2 },
  lens: {
    position: 'absolute', left: 0, top: (DOCK_HEIGHT - LENS_HEIGHT) / 2, height: LENS_HEIGHT, borderRadius: LENS_HEIGHT / 2,
    overflow: 'hidden', borderWidth: 0.7, borderColor: 'rgba(87,91,105,0.3)',
  },
});
