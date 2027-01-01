import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useState, type ComponentType } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassDock } from '../../../ui/dock/GlassDock';
import { dockBottom } from '../../../ui/dock/model';
import { useAuth } from '../../../lib/auth';
import { useUnreadCount } from '../../../lib/data';
import { brand, palette, space } from '../../../theme/tokens';
import {
  contentWidth,
  IconBottega,
  IconChat,
  IconDevice,
  IconPerson,
  IconWrench,
  Txt,
} from '../../../ui';
import { glassFallback, useGlass } from '../../../ui/glass';
import { SIDE_WIDTH, SideDock, useSideGeometry } from '../../../ui/dock/SideDock';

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

/**
 * Barra a pillola flottante in basso con le schede principali, più il pulsante
 * tondo del profilo in alto a destra (come nelle app di Apple).
 */
function MenuBar({ state, navigateToTab }: BarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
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
  const rail = useSideGeometry();
  const side = rail.side;
  // Sopra la testata nera il vetro è scuro; nella colonna laterale segue il tema.
  const profileGlass = useGlass(side ? 'auto' : 'dark', true);
  const gold = side ? palette.oro : brand.oro;

  return (
    <>
      <Pressable
        onPress={() => navigate('profilo')}
        accessibilityRole="button"
        accessibilityLabel={count ? `Profilo e impostazioni, ${count} notifiche da leggere` : 'Profilo e impostazioni'}
        accessibilityState={{ selected: onProfile }}
        hitSlop={6}
        ref={profileGlass}
        style={({ pressed }) => ({
          position: 'absolute',
          // Con il dock laterale il profilo è un cerchio separato sopra la colonna,
          // nella stessa fascia (come il tasto indietro nelle app di sistema).
          ...(side
            ? { bottom: insets.bottom + 12 + rail.height + 12, right: rail.right }
            : { top: insets.top + 10, right: Math.max(0, (width - contentWidth) / 2) + space.l }),
          // Mentre si scorre sul dock sfuma insieme alla pagina.
          zIndex: side ? 8 : 20,
          width: side ? SIDE_WIDTH : 44,
          height: side ? SIDE_WIDTH : 44,
          borderRadius: side ? SIDE_WIDTH / 2 : 22,
          alignItems: 'center',
          justifyContent: 'center',
          // Stesso vetro del dock: è un controllo che galleggia sopra la testata.
          ...glassFallback(side ? 'auto' : 'dark'),
          ...(onProfile ? { borderWidth: 2, borderColor: gold } : null),
          transform: [{ scale: pressed ? 0.92 : 1 }],
        })}
      >
        {initials ? (
          <Txt weight="700" numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: gold, fontSize: 16, lineHeight: 20 }}>
            {initials}
          </Txt>
        ) : (
          <IconPerson size={24} color={gold} />
        )}
        {count ? <View style={{ position: 'absolute', top: 1, right: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: palette.sienaSulNero, borderWidth: 2, borderColor: brand.fondo }} /> : null}
      </Pressable>

      {side ? (
        <SideDock
          items={BAR}
          active={BAR.findIndex(({ name }) => name === current)}
          select={(index) => navigate(BAR[index].name)}
        />
      ) : (
        <GlassDock
          items={BAR}
          active={BAR.findIndex(({ name }) => name === current)}
          bottom={dockBottom(insets.bottom)}
          select={(index) => navigate(BAR[index].name)}
        />
      )}
    </>
  );
}

/**
 * Le sezioni si preparano una alla volta mentre la Home è ferma: alla prima
 * apertura la testata nera è già al suo posto, senza un lampo bianco.
 */
function usePrepared() {
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (count >= SECTIONS.length) return;
    const timer = setTimeout(() => setCount(count + 1), count === 1 ? 900 : 200);
    return () => clearTimeout(timer);
  }, [count]);
  return count;
}

export default function TabsLayout() {
  const prepared = usePrepared();
  return (
    <Tabs
      tabBar={(props) => <MenuBar state={props.state} navigateToTab={props.navigateToTab} />}
      screenOptions={{ headerShown: false, tabBarPosition: 'bottom', sceneStyle: { backgroundColor: palette.nero } }}
    >
      {SECTIONS.map(({ name, title }, i) => (
        <Tabs.Screen key={name} name={name} options={{ title, lazy: i >= prepared }} />
      ))}
    </Tabs>
  );
}
