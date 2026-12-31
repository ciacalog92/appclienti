import { Tabs } from 'expo-router/js-tabs';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Animated, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../lib/auth';
import { useUnreadCount } from '../../../lib/data';
import { useTheme } from '../../../theme/ThemeProvider';
import { palette, space } from '../../../theme/tokens';
import { IconBottega, IconChat, IconDevice, IconPerson, IconWrench, Txt } from '../../../ui';
import { Glass, TabChromeContext, usePressClass, useReduceMotion, type TabChrome } from '../../../ui/glass';

type Icon = ComponentType<{ size?: number; color?: string }>;

/** Le cinque sezioni principali, nello stesso ordine di prima. */
const SECTIONS: { name: string; title: string; Icon: Icon }[] = [
  { name: 'index', title: 'Home', Icon: IconBottega },
  { name: 'dispositivi', title: 'Dispositivi', Icon: IconDevice },
  { name: 'riparazioni', title: 'Riparazioni', Icon: IconWrench },
  { name: 'assistenza', title: 'Assistenza', Icon: IconChat },
  { name: 'profilo', title: 'Profilo', Icon: IconPerson },
];

interface BarProps {
  state: { index: number; routes: { name: string; key: string }[] };
  navigateToTab: (routeKey: string) => void;
}

/** Le quattro schede della barra flottante in basso (Profilo si apre dal pulsante tondo in alto). */
const BAR = SECTIONS.filter((s) => s.name !== 'profilo');

/** Distanza tra bordo della barra ed evidenziazione: raggio interno = raggio esterno − INSET (forme concentriche). */
const INSET = 6;
const MAX_WIDTH = 520;

/**
 * Barra delle schede in vetro ("Liquid Glass"), fluttuante sopra i contenuti,
 * più il pulsante tondo del profilo in alto a destra, come nelle app di Apple:
 * - l'evidenziazione della scheda attiva scivola da una scheda all'altra;
 * - scorrendo verso il basso la barra si riduce alla sola scheda attiva e torna
 *   intera scorrendo verso l'alto o toccandola (in modalità senior resta intera);
 * - le schede reagiscono al tocco; "Riduci movimento" toglie le animazioni.
 */
function MenuBar({ state, navigateToTab, collapsed, onExpand }: BarProps & { collapsed: boolean; onExpand: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const { user } = useAuth();
  const unread = useUnreadCount();
  const current = state.routes[state.index]?.name;
  const count = unread.data?.count ?? 0;
  const navigate = (name: string) => {
    const r = state.routes.find((x) => x.name === name);
    if (r) navigateToTab(r.key);
  };
  const initials = (user?.fullName ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  const onProfile = current === 'profilo';

  const H = t.senior ? 76 : 66;
  const fullW = Math.min(screenW - space.l * 2, MAX_WIDTH);
  const slotW = (fullW - INSET * 2) / BAR.length;
  const selIndex = BAR.findIndex((s) => s.name === current);
  const compact = collapsed && !t.senior && selIndex >= 0;

  const sel = useRef(new Animated.Value(Math.max(selIndex, 0))).current;
  const shrink = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (selIndex < 0) return;
    if (reduceMotion) sel.setValue(selIndex);
    else Animated.spring(sel, { toValue: selIndex, useNativeDriver: false, damping: 18, stiffness: 220, mass: 0.9 }).start();
  }, [selIndex, reduceMotion, sel]);
  useEffect(() => {
    const to = compact ? 1 : 0;
    if (reduceMotion) shrink.setValue(to);
    else Animated.spring(shrink, { toValue: to, useNativeDriver: false, damping: 20, stiffness: 200 }).start();
  }, [compact, reduceMotion, shrink]);

  const barW = shrink.interpolate({ inputRange: [0, 1], outputRange: [fullW, H] });
  const left = shrink.interpolate({ inputRange: [0, 1], outputRange: [(screenW - fullW) / 2, space.l] });
  const pillW = shrink.interpolate({ inputRange: [0, 1], outputRange: [slotW, H - INSET * 2] });
  const pillX = Animated.multiply(Animated.multiply(sel, slotW), Animated.subtract(1, shrink));
  const profilePress = usePressClass();

  return (
    <>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 6, right: space.l, zIndex: 20 }}>
        <Glass style={{ width: 44, height: 44, borderRadius: 22 }}>
          <Pressable
            onPress={() => navigate('profilo')}
            accessibilityRole="button"
            accessibilityLabel={count ? `Profilo e impostazioni, ${count} notifiche da leggere` : 'Profilo e impostazioni'}
            accessibilityState={{ selected: onProfile }}
            hitSlop={6}
            style={{ flex: 1 }}
          >
            {({ pressed }) => (
              <View
                ref={profilePress}
                style={{
                  flex: 1,
                  borderRadius: 22,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: onProfile ? 2 : 0,
                  borderColor: palette.oro,
                  transform: [{ scale: pressed ? 0.9 : 1 }],
                }}
              >
                {initials ? (
                  <Txt weight="700" style={{ fontSize: 16, lineHeight: 20 }}>
                    {initials}
                  </Txt>
                ) : (
                  <IconPerson size={24} color={palette.avorio} />
                )}
              </View>
            )}
          </Pressable>
        </Glass>
        {count ? (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', top: 1, right: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: palette.sienaSulNero, borderWidth: 2, borderColor: palette.nero }}
          />
        ) : null}
      </View>

      <Animated.View style={{ position: 'absolute', bottom: insets.bottom + 12, left, width: barW, height: H, zIndex: 10 }}>
        <Glass role="tablist" accessibilityRole="tablist" style={{ flex: 1, borderRadius: H / 2, overflow: 'hidden' }}>
          {selIndex >= 0 ? (
            <Animated.View
              pointerEvents="none"
              style={{ position: 'absolute', top: INSET, left: INSET, height: H - INSET * 2, width: pillW, transform: [{ translateX: pillX }] }}
            >
              <Glass kind="selection" style={{ flex: 1, borderRadius: (H - INSET * 2) / 2 }} />
            </Animated.View>
          ) : null}
          {BAR.map(({ name, title, Icon }, index) => {
            const on = name === current;
            const hidden = compact && !on;
            // In forma ridotta la scheda attiva va al centro della capsula.
            const shiftX = Animated.multiply(shrink, (H - slotW) / 2 - INSET - index * slotW);
            return (
              <Animated.View
                key={name}
                pointerEvents={hidden ? 'none' : 'auto'}
                accessibilityElementsHidden={hidden}
                importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
                style={{
                  position: 'absolute',
                  top: INSET,
                  left: INSET + index * slotW,
                  width: slotW,
                  height: H - INSET * 2,
                  opacity: on ? 1 : Animated.subtract(1, shrink),
                  transform: [{ translateX: shiftX }],
                }}
              >
                <TabButton
                  title={title}
                  Icon={Icon}
                  on={on}
                  focusable={!hidden}
                  shrink={shrink}
                  compact={compact}
                  onPress={compact ? onExpand : () => navigate(name)}
                />
              </Animated.View>
            );
          })}
        </Glass>
      </Animated.View>
    </>
  );
}

function TabButton({
  title,
  Icon,
  on,
  focusable,
  shrink,
  compact,
  onPress,
}: {
  title: string;
  Icon: Icon;
  on: boolean;
  focusable: boolean;
  shrink: Animated.Value;
  compact: boolean;
  onPress: () => void;
}) {
  const pressRef = usePressClass();
  const color = on ? palette.oro : palette.avorio;
  const iconDrop = shrink.interpolate({ inputRange: [0, 1], outputRange: [0, 8] });
  return (
    <Pressable
      onPress={onPress}
      role="tab"
      accessibilityRole="tab"
      accessibilityLabel={compact ? `${title}, mostra tutte le schede` : title}
      accessibilityState={{ selected: on }}
      focusable={focusable}
      style={{ flex: 1 }}
    >
      {({ pressed }) => (
        <View
          ref={pressRef}
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            // Il vetro reagisce al tocco: la scheda si comprime e torna con un piccolo rimbalzo.
            transform: [{ scale: pressed ? 0.9 : 1 }],
          }}
        >
          <Animated.View style={{ transform: [{ translateY: iconDrop }] }}>
            <Icon size={24} color={color} />
          </Animated.View>
          <Animated.View style={{ opacity: Animated.subtract(1, shrink) }}>
            <Txt variant="caption" weight="600" numberOfLines={1} style={{ fontSize: 11, lineHeight: 14, color }}>
              {title}
            </Txt>
          </Animated.View>
        </View>
      )}
    </Pressable>
  );
}

export default function TabsLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const lastY = useRef(0);
  const onScroll = useCallback((y: number) => {
    const dy = y - lastY.current;
    lastY.current = y;
    if (y < 24) setCollapsed(false);
    else if (dy > 6) setCollapsed(true);
    else if (dy < -6) setCollapsed(false);
  }, []);
  const chrome = useMemo<TabChrome>(() => ({ onScroll }), [onScroll]);
  return (
    <TabChromeContext.Provider value={chrome}>
      <Tabs
        tabBar={(props) => (
          <MenuBar state={props.state} navigateToTab={props.navigateToTab} collapsed={collapsed} onExpand={() => setCollapsed(false)} />
        )}
        screenListeners={{
          focus: () => {
            lastY.current = 0;
            setCollapsed(false);
          },
        }}
        screenOptions={{ headerShown: false, tabBarPosition: 'bottom', sceneStyle: { backgroundColor: palette.nero } }}
      >
        {SECTIONS.map(({ name, title }) => (
          <Tabs.Screen key={name} name={name} options={{ title }} />
        ))}
      </Tabs>
    </TabChromeContext.Provider>
  );
}
