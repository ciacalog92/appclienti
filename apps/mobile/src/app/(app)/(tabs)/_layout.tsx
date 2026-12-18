import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useState, type ComponentType } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { routes } from '@bottega/shared';
import { useFeatures, useUnreadCount } from '../../../lib/data';
import { useTheme } from '../../../theme/ThemeProvider';
import { palette, radius, space } from '../../../theme/tokens';
import {
  IconBell,
  IconBottega,
  IconChat,
  IconChevron,
  IconClose,
  IconDevice,
  IconDocument,
  IconMenu,
  IconPerson,
  IconShield,
  IconSpark,
  IconWrench,
  Monogram,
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

/**
 * Barra in alto con il menu "hamburger", al posto delle schede in basso.
 * Il menu elenca le sezioni principali e le scorciatoie più usate.
 */
function MenuBar({ state, navigateToTab }: BarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const f = useFeatures();
  const unread = useUnreadCount();
  const [open, setOpen] = useState(false);
  const current = state.routes[state.index]?.name;
  const count = unread.data?.count ?? 0;
  const navigate = (name: string) => {
    const r = state.routes.find((x) => x.name === name);
    if (r) navigateToTab(r.key);
  };

  const go = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const extra: ({ label: string; Icon: Icon; to: string } | false)[] = [
    f.aiDiagnosis && { label: 'Diagnosi guidata', Icon: IconSpark, to: routes.diagnosis() },
    f.linkRepairByCode && { label: 'Collega una riparazione', Icon: IconWrench, to: '/collega' },
    { label: 'Documenti', Icon: IconDocument, to: routes.documents() },
    { label: 'Piani di assistenza', Icon: IconShield, to: routes.plans() },
    { label: count ? `Notifiche (${count > 99 ? '99+' : count})` : 'Notifiche', Icon: IconBell, to: routes.notifications() },
  ];
  const shortcuts = extra.filter((x): x is Exclude<typeof x, false> => !!x);
  const row = t.minTouch + 2;

  return (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: 'rgba(245,245,247,0.94)',
        borderBottomWidth: 0.5,
        borderBottomColor: palette.filetto,
        ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' } as object) : null),
      }}
    >
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.m }}>
        <Pressable
          onPress={() => navigate('index')}
          accessibilityRole="button"
          accessibilityLabel="Bottega Tech, vai alla Home"
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 }}
        >
          <Monogram size={30} />
          <Txt variant="lead" weight="600">
            Bottega Tech
          </Txt>
        </Pressable>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={count ? `Apri il menu, ${count} notifiche da leggere` : 'Apri il menu'}
          hitSlop={6}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? palette.premuto : 'transparent' })}
        >
          <IconMenu size={26} />
          {count ? <View style={{ position: 'absolute', top: 9, right: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: palette.siena }} /> : null}
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Chiudi il menu" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }} />
          <View
            accessibilityViewIsModal
            style={{ width: Math.min(340, Math.max(280, t.scale * 300)), maxWidth: '86%', backgroundColor: palette.nero, paddingTop: insets.top, paddingBottom: insets.bottom, boxShadow: '0 0 24px rgba(0,0,0,0.12)' }}
          >
            <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.l }}>
              <Txt variant="h2">Menu</Txt>
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Chiudi il menu"
                hitSlop={6}
                style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? palette.premuto : palette.neroRialzato2 })}
              >
                <IconClose size={22} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: space.l, paddingTop: space.s, gap: space.xl }}>
              <View style={{ backgroundColor: palette.neroRialzato, borderRadius: radius.card, overflow: 'hidden' }}>
                {SECTIONS.map(({ name, title, Icon }, i) => {
                  const on = name === current;
                  return (
                    <Pressable
                      key={name}
                      onPress={() => go(() => navigate(name))}
                      accessibilityRole="button"
                      accessibilityLabel={title}
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => ({
                        minHeight: row,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: space.m,
                        paddingHorizontal: space.l,
                        backgroundColor: pressed ? palette.neroRialzato2 : on ? palette.oroVelo : 'transparent',
                        borderTopWidth: i ? 0.5 : 0,
                        borderTopColor: palette.cartaFiletto,
                      })}
                    >
                      <Icon size={22} color={on ? palette.oro : palette.avorioSpento} />
                      <Txt variant="body" weight={on ? '600' : '400'} tone={on ? 'gold' : 'primary'} style={{ flex: 1 }}>
                        {title}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ gap: space.s }}>
                <Txt variant="caption" tone="secondary" weight="600" style={{ textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: space.s }}>
                  Scorciatoie
                </Txt>
                <View style={{ backgroundColor: palette.neroRialzato, borderRadius: radius.card, overflow: 'hidden' }}>
                  {shortcuts.map(({ label, Icon, to }, i) => (
                    <Pressable
                      key={to}
                      onPress={() => go(() => router.push(to))}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      style={({ pressed }) => ({
                        minHeight: row,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: space.m,
                        paddingHorizontal: space.l,
                        backgroundColor: pressed ? palette.neroRialzato2 : 'transparent',
                        borderTopWidth: i ? 0.5 : 0,
                        borderTopColor: palette.cartaFiletto,
                      })}
                    >
                      <Icon size={22} />
                      <Txt variant="body" style={{ flex: 1 }}>
                        {label}
                      </Txt>
                      <IconChevron />
                    </Pressable>
                  ))}
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <MenuBar state={props.state} navigateToTab={props.navigateToTab} />}
      screenOptions={{ headerShown: false, tabBarPosition: 'top', sceneStyle: { backgroundColor: palette.nero } }}
    >
      {SECTIONS.map(({ name, title }) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}
