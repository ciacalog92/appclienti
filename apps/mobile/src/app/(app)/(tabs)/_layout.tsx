import { Tabs } from 'expo-router/js-tabs';
import type { ComponentType } from 'react';
import { Platform, Text, useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../theme/ThemeProvider';
import { palette } from '../../../theme/tokens';
import { IconBottega, IconChat, IconDevice, IconPerson, IconWrench } from '../../../ui';

type Icon = ComponentType<{ size?: number; color?: string }>;

const TITLES = ['Home', 'Dispositivi', 'Riparazioni', 'Assistenza', 'Profilo'];
const LONGEST = Math.max(...TITLES.map((x) => x.length));

/** Etichetta su una riga: su iPhone e Android si restringe quanto basta invece di troncarsi. */
const label = (title: string, fontSize: number) => ({ color }: { color: ColorValue }) => (
  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.3} style={{ color, fontSize, fontWeight: '500', marginTop: 2 }}>
    {title}
  </Text>
);

const tab = (title: string, Icon: Icon, fontSize: number, iconSize: number) => ({
  title,
  tabBarLabel: label(title, fontSize),
  tabBarAccessibilityLabel: title,
  tabBarIcon: ({ color }: { color: unknown }) => <Icon color={typeof color === 'string' ? color : undefined} size={iconSize} />,
});

/** Barra delle schede come quella di iOS: scura, traslucida, filetto sottile, etichette piccole. */
export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wanted = t.senior ? 13 : 10.5;
  // Sul web adjustsFontSizeToFit non fa nulla: si stima la misura che entra nella scheda.
  const fs = Platform.OS === 'web' ? Math.min(wanted, Math.floor((width / TITLES.length - 6) / (LONGEST * 0.55))) : wanted;
  const iconSize = t.senior ? 28 : 25;
  const bottom = Math.max(insets.bottom, 10);
  const height = (t.senior ? 68 : 60) + bottom;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: palette.nero },
        tabBarStyle: {
          backgroundColor: 'rgba(255,255,255,0.94)',
          borderTopColor: palette.filetto,
          borderTopWidth: 0.5,
          height,
          paddingTop: 6,
          paddingBottom: bottom,
          ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' } as object) : null),
        },
        tabBarActiveTintColor: palette.oro,
        tabBarInactiveTintColor: '#8C8478',
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarAllowFontScaling: true,
      }}
    >
      <Tabs.Screen name="index" options={tab(TITLES[0], IconBottega, fs, iconSize)} />
      <Tabs.Screen name="dispositivi" options={tab(TITLES[1], IconDevice, fs, iconSize)} />
      <Tabs.Screen name="riparazioni" options={tab(TITLES[2], IconWrench, fs, iconSize)} />
      <Tabs.Screen name="assistenza" options={tab(TITLES[3], IconChat, fs, iconSize)} />
      <Tabs.Screen name="profilo" options={tab(TITLES[4], IconPerson, fs, iconSize)} />
    </Tabs>
  );
}
