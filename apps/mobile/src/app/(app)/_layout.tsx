import { Stack } from 'expo-router';
import { headerOptions } from '../../theme/navigation';

export const unstable_settings = { anchor: '(tabs)' };

/** Schede principali più le schermate di dettaglio, aperte anche dalle notifiche. */
export default function AppLayout() {
  return (
    <Stack screenOptions={{ ...headerOptions(), title: '' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="console/index" options={{ title: 'Console agente' }} />
      <Stack.Screen name="console/[id]" options={{ title: 'Conversazione' }} />
      <Stack.Screen name="dispositivi/[id]" options={{ title: 'Passaporto' }} />
      <Stack.Screen name="dispositivi/nuovo" options={{ title: 'Nuovo dispositivo', presentation: 'modal' }} />
      <Stack.Screen name="riparazioni/[id]/index" options={{ title: 'Riparazione' }} />
      <Stack.Screen name="riparazioni/[id]/preventivo" options={{ title: 'Preventivo' }} />
      <Stack.Screen name="prenota" options={{ title: 'Prenota' }} />
      <Stack.Screen name="prenotazioni/[id]" options={{ title: 'Prenotazione' }} />
      <Stack.Screen name="pagamento" options={{ title: 'Pagamento', presentation: 'modal' }} />
      <Stack.Screen name="piani/index" options={{ headerLargeTitle: true, title: 'Piani' }} />
      <Stack.Screen name="piani/[code]" options={{ title: 'Piano' }} />
      <Stack.Screen name="documenti" options={{ headerLargeTitle: true, title: 'Documenti' }} />
      <Stack.Screen name="notifiche" options={{ headerLargeTitle: true, title: 'Notifiche' }} />
      <Stack.Screen name="assistenza/[id]" options={{ title: 'Conversazione' }} />
      <Stack.Screen name="assistenza/nuovo" options={{ title: 'Nuova richiesta', presentation: 'modal' }} />
      <Stack.Screen name="impostazioni/privacy" options={{ title: 'Privacy e consensi' }} />
      <Stack.Screen name="impostazioni/accessibilita" options={{ title: 'Accessibilità' }} />
      <Stack.Screen name="impostazioni/sessioni" options={{ title: 'Sessioni' }} />
      <Stack.Screen name="impostazioni/telefono" options={{ title: 'Numero di telefono' }} />
      <Stack.Screen name="diagnosi/index" options={{ title: 'Diagnosi guidata' }} />
      <Stack.Screen name="diagnosi/[id]" options={{ title: 'Diagnosi' }} />
      <Stack.Screen name="gruppi/index" options={{ headerLargeTitle: true, title: 'Famiglia e azienda' }} />
      <Stack.Screen name="gruppi/[id]" options={{ title: 'Gruppo' }} />
      <Stack.Screen name="invito/[code]" options={{ title: 'Invito', presentation: 'modal' }} />
      <Stack.Screen name="collega" options={{ title: 'Collega una riparazione', presentation: 'modal' }} />
      <Stack.Screen name="demo" options={{ title: 'Strumenti demo' }} />
    </Stack>
  );
}
