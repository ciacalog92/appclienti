import { Tabs } from 'expo-router/js-tabs';
import { type ComponentType } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../lib/auth';
import { useUnreadCount } from '../../../lib/data';
import { palette, space } from '../../../theme/tokens';
import {
  IconBottega,
  IconChat,
  IconDevice,
  IconPerson,
  IconWrench,
  Txt,
} from '../../../ui';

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

const blur = Platform.OS === 'web' ? ({ backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)' } as object) : null;

/**
 * Barra a pillola flottante in basso con le schede principali, più il pulsante
 * tondo del profilo in alto a destra (come nelle app di Apple).
 */
function MenuBar({ state, navigateToTab }: BarProps) {
  const insets = useSafeAreaInsets();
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

  return (
    <>
      <Pressable
        onPress={() => navigate('profilo')}
        accessibilityRole="button"
        accessibilityLabel={count ? `Profilo e impostazioni, ${count} notifiche da leggere` : 'Profilo e impostazioni'}
        accessibilityState={{ selected: onProfile }}
        hitSlop={6}
        style={({ pressed }) => ({
          position: 'absolute',
          top: insets.top + 6,
          right: space.l,
          zIndex: 20,
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? palette.premuto : palette.barra,
          borderWidth: onProfile ? 2 : 0.5,
          borderColor: onProfile ? palette.oro : palette.filetto,
          boxShadow: palette.ombra,
          ...blur,
        })}
      >
        {initials ? (
          <Txt weight="700" style={{ fontSize: 16, lineHeight: 20 }}>
            {initials}
          </Txt>
        ) : (
          <IconPerson size={24} color={palette.avorio} />
        )}
        {count ? <View style={{ position: 'absolute', top: 1, right: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: palette.sienaSulNero, borderWidth: 2, borderColor: palette.nero }} /> : null}
      </Pressable>

      <View
        accessibilityRole="tablist"
        style={{
          position: 'absolute',
          left: space.l,
          right: space.l,
          bottom: insets.bottom + 12,
          zIndex: 10,
          alignSelf: 'center',
          maxWidth: 520,
          marginHorizontal: 'auto',
          flexDirection: 'row',
          padding: 6,
          gap: 4,
          borderRadius: 999,
          backgroundColor: palette.barra,
          borderWidth: 0.5,
          borderColor: palette.filetto,
          boxShadow: palette.ombra,
          ...blur,
        }}
      >
        {BAR.map(({ name, title, Icon }) => {
          const on = name === current;
          return (
            <Pressable
              key={name}
              onPress={() => navigate(name)}
              accessibilityRole="tab"
              accessibilityLabel={title}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 54,
                borderRadius: 999,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                backgroundColor: on ? palette.neroRialzato2 : pressed ? palette.neroRialzato : 'transparent',
              })}
            >
              <Icon size={24} color={on ? palette.oro : palette.avorio} />
              <Txt variant="caption" weight="600" numberOfLines={1} style={{ fontSize: 11, lineHeight: 14, color: on ? palette.oro : palette.avorio }}>
                {title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <MenuBar state={props.state} navigateToTab={props.navigateToTab} />}
      screenOptions={{ headerShown: false, tabBarPosition: 'bottom', sceneStyle: { backgroundColor: palette.nero } }}
    >
      {SECTIONS.map(({ name, title }) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}
