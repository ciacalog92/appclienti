import { Stack } from 'expo-router';
import { headerOptions } from '../../theme/navigation';

export const unstable_settings = { anchor: 'benvenuto' };

export default function AuthLayout() {
  return (
    <Stack screenOptions={headerOptions()}>
      <Stack.Screen name="benvenuto" options={{ headerShown: false }} />
      <Stack.Screen name="accedi" options={{ title: 'Accedi' }} />
      <Stack.Screen name="registrati" options={{ title: 'Crea un account' }} />
      <Stack.Screen name="codice" options={{ title: 'Accedi con un codice' }} />
    </Stack>
  );
}
