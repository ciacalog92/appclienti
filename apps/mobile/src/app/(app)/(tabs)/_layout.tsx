import { Tabs } from 'expo-router/js-tabs';
import type { ComponentType } from 'react';
import { Text, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts, palette } from '../../../theme/tokens';
import { IconBottega, IconChat, IconDevice, IconPerson, IconWrench } from '../../../ui';

type Icon = ComponentType<{ size?: number; color?: string }>;

/** Etichetta su una riga: su iPhone e Android si restringe quanto basta invece di troncarsi. */
const label = (title: string, fontSize: number) => ({ color }: { color: ColorValue }) => (
  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.3} style={{ color, fontSize, fontWeight: '600' }}>
    {title}
  </Text>
);

const tab = (title: string, Icon: Icon, fontSize: number) => ({
  title,
  tabBarLabel: label(title, fontSize),
  tabBarAccessibilityLabel: title,
  tabBarIcon: ({ color, size }: { color: unknown; size: number }) => <Icon color={typeof color === 'string' ? color : undefined} size={size} />,
});

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const height = (t.senior ? 70 : 60) + insets.bottom;
  const fs = t.senior ? 14 : 12;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: palette.nero },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.insegna, color: palette.oro, fontSize: t.senior ? 26 : 22 },
        headerTitleAlign: 'left',
        sceneStyle: { backgroundColor: palette.nero },
        tabBarStyle: { backgroundColor: palette.nero, borderTopColor: palette.filetto, height, paddingTop: 6 },
        tabBarActiveTintColor: palette.oro,
        tabBarInactiveTintColor: palette.avorioTenue,
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarIconStyle: t.senior ? { transform: [{ scale: 1.15 }] } : undefined,
        tabBarAllowFontScaling: true,
      }}
    >
      <Tabs.Screen name="index" options={{ ...tab('Home', IconBottega, fs), headerShown: false }} />
      <Tabs.Screen name="dispositivi" options={tab('Dispositivi', IconDevice, fs)} />
      <Tabs.Screen name="riparazioni" options={tab('Riparazioni', IconWrench, fs)} />
      <Tabs.Screen name="assistenza" options={tab('Assistenza', IconChat, fs)} />
      <Tabs.Screen name="profilo" options={tab('Profilo', IconPerson, fs)} />
    </Tabs>
  );
}
