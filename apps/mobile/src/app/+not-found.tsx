import { router } from 'expo-router';
import { Button, Screen, Txt } from '../ui';

export default function NotFound() {
  return (
    <Screen edges={['top', 'bottom']}>
      <Txt serif variant="h1">
        Pagina non trovata
      </Txt>
      <Txt tone="secondary">Il link potrebbe essere scaduto o non più valido.</Txt>
      <Button label="Torna alla Home" onPress={() => router.replace('/')} />
    </Screen>
  );
}
