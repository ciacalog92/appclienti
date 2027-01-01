import { Tabs } from 'expo-router/js-tabs';
import { type ComponentType } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DockScrollProvider } from '../../../ui/dock/DockScroll';
import { GlassDock } from '../../../ui/dock/GlassDock';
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
import { SIDE_WIDTH, SideDock, useSideGeometry, useSideInset } from '../../../ui/dock/SideDock';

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
            ? { bottom: insets.bottom + 12 + rail.height + 12, right: rail.right + (SIDE_WIDTH - 44) / 2 }
            : { top: insets.top + 10, right: Math.max(0, (width - contentWidth) / 2) + space.l }),
          zIndex: 20,
          width: 44,
          height: 44,
          borderRadius: 22,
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
          bottom={insets.bottom + 12}
          select={(index) => navigate(BAR[index].name)}
        />
      )}
    </>
  );
}

export default function TabsLayout() {
  // Con il dock laterale le schede lasciano libera la colonna di destra.
  const sideInset = useSideInset();
  return (
    <DockScrollProvider>
      <Tabs
        tabBar={(props) => <MenuBar state={props.state} navigateToTab={props.navigateToTab} />}
        screenOptions={{ headerShown: false, tabBarPosition: 'bottom', sceneStyle: { backgroundColor: palette.nero, paddingRight: sideInset } }}
      >
        {SECTIONS.map(({ name, title }) => (
          <Tabs.Screen key={name} name={name} options={{ title }} />
        ))}
      </Tabs>
    </DockScrollProvider>
  );
}
