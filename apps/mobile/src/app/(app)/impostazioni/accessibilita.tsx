import { useState } from 'react';
import { errorMessage } from '../../../lib/api';
import { usePrefs } from '../../../lib/prefs';
import { Choices, Screen, ToggleRow, Txt } from '../../../ui';

export default function Accessibilita() {
  const { senior, setSenior, aspetto, setAspetto } = usePrefs();
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen>
      <Choices
        label="Aspetto"
        options={[
          { value: 'auto', label: 'Automatico', detail: 'Come il telefono' },
          { value: 'light', label: 'Giorno' },
          { value: 'dark', label: 'Notte' },
        ]}
        value={aspetto}
        onChange={setAspetto}
      />
      <ToggleRow
        label="Testo grande"
        detail="Caratteri più grandi del 25% e pulsanti più alti. Vale su tutti i dispositivi con cui accedi."
        value={senior}
        onChange={(v) => setSenior(v).catch((e) => setError(errorMessage(e)))}
      />
      {error ? <Txt tone="alert">{error}</Txt> : null}
      <Txt tone="secondary">
        L’app segue anche la dimensione del testo scelta nelle impostazioni del telefono e funziona con VoiceOver e TalkBack.
      </Txt>
    </Screen>
  );
}
