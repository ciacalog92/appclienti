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

/** Le quattro schede della barra flottante in basso (Profilo sta nel menu). */
const BAR = SECTIONS.filter((s) => s.name !== 'profilo');

const blur = Platform.OS === 'web' ? ({ backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)' } as object) : null;

/**
 * Barra a pillola flottante in basso con le schede principali, più un pulsante
 * tondo in alto a destra che apre il menu con Profilo e le scorciatoie.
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
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={count ? `Apri il menu, ${count} notifiche da leggere` : 'Apri il menu'}
        hitSlop={6}
        style={({ pressed }) => ({
          position: 'absolute',
          top: insets.top + 10,
          right: space.l,
          zIndex: 10,
          width: 48,
          height: 48,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? palette.premuto : palette.barra,
          borderWidth: 0.5,
          borderColor: palette.filetto,
          boxShadow: palette.ombra,
          ...blur,
        })}
      >
        <IconMenu size={24} />
        {count ? <View style={{ position: 'absolute', top: 10, right: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: palette.sienaSulNero, borderWidth: 2, borderColor: palette.neroRialzato2 }} /> : null}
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

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Chiudi il menu" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} />
          <View
            accessibilityViewIsModal
            style={{ width: Math.min(340, Math.max(280, t.scale * 300)), maxWidth: '86%', backgroundColor: palette.nero, paddingTop: insets.top, paddingBottom: insets.bottom, boxShadow: '0 0 30px rgba(0,0,0,0.6)' }}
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
                        borderTopColor: palette.filetto,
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
                        borderTopColor: palette.filetto,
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
