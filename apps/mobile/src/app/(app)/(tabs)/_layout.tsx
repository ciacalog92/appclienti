import { Tabs } from 'expo-router/js-tabs';
import { type ComponentType } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.15;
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
          top: insets.top + 10,
          right: Math.max(0, (width - contentWidth) / 2) + space.l,
          zIndex: 20,
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? brand.bordo : brand.pannello,
          borderWidth: onProfile ? 2 : 0.5,
          borderColor: onProfile ? brand.oro : brand.bordo,
          boxShadow: palette.ombra,
          ...blur,
        })}
      >
        {initials ? (
          <Txt weight="700" numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: brand.oro, fontSize: 16, lineHeight: 20 }}>
            {initials}
          </Txt>
        ) : (
          <IconPerson size={24} color={brand.oro} />
        )}
        {count ? <View style={{ position: 'absolute', top: 1, right: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: palette.sienaSulNero, borderWidth: 2, borderColor: brand.fondo }} /> : null}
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
          borderRadius: 23,
          backgroundColor: brand.fondo,
          borderWidth: 0.5,
          borderColor: brand.bordo,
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
                borderRadius: 17,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                borderWidth: 1,
                borderColor: on ? brand.bordo : 'transparent',
                backgroundColor: on ? brand.pannello : pressed ? brand.riflesso : 'transparent',
              })}
            >
              <Icon size={24} color={on ? brand.oro : brand.secondario} />
              <Txt
                variant="caption"
                weight={on ? '700' : '500'}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={{ fontSize: compact ? 11 : 12, lineHeight: 16, color: on ? brand.oro : brand.secondario }}
              >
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
