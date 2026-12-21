import { ActivityIndicator, View } from 'react-native';
import { errorMessage } from '../lib/api';
import { palette, radius, space } from '../theme/tokens';
import { Button } from './Button';
import { Screen } from './Screen';
import { Txt } from './Txt';

export function Loading({ label = 'Caricamento' }: { label?: string }) {
  return (
    <View accessible accessibilityLabel={label} accessibilityRole="progressbar" style={{ paddingVertical: space.huge, alignItems: 'center' }}>
      <ActivityIndicator color={palette.oro} size="large" />
    </View>
  );
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={{ gap: space.m, padding: space.l, backgroundColor: palette.sienaVelo, borderRadius: radius.carta }} accessibilityLiveRegion="polite">
      <Txt tone="alert">{errorMessage(error)}</Txt>
      {onRetry ? <Button label="Riprova" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

/** Schermata intera di caricamento o errore, per le pagine di dettaglio. */
export function ScreenState({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  return <Screen>{error ? <ErrorNote error={error} onRetry={onRetry} /> : <Loading />}</Screen>;
}

/** Stato vuoto: dice cosa fare, non come sentirsi. */
export function Empty({ text, action }: { text: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ gap: space.l, padding: space.xl, backgroundColor: palette.neroRialzato, borderRadius: radius.card }}>
      <Txt tone="secondary">{text}</Txt>
      {action ? <Button label={action.label} variant="secondary" onPress={action.onPress} /> : null}
    </View>
  );
}
