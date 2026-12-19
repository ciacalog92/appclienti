import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { formatTime, formatWeekday, type SlotDTO } from '@bottega/shared';
import { space } from '../theme/tokens';
import { Choices } from './Choice';
import { Txt } from './Txt';

/** Scelta del giorno e poi dell'orario, con gli slot reali del gestionale. */
export function SlotPicker({ slots, value, onChange }: { slots: SlotDTO[]; value: string | null; onChange: (id: string) => void }) {
  const days = useMemo(() => {
    const map = new Map<string, SlotDTO[]>();
    for (const s of slots) {
      const key = formatWeekday(s.startsAt);
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return [...map.entries()];
  }, [slots]);
  const selectedDay = days.find(([, list]) => list.some((s) => s.id === value))?.[0] ?? null;
  const [day, setDay] = useState<string | null>(selectedDay);
  const current = day ?? days[0]?.[0] ?? null;

  if (!days.length) return <Txt tone="secondary">Nessun orario libero nei prossimi giorni. Prova un’altra sede o modalità, oppure scrivici.</Txt>;
  return (
    <View style={{ gap: space.l }}>
      <Choices label="Giorno" options={days.map(([d]) => ({ value: d, label: d }))} value={current} onChange={setDay} />
      {current ? (
        <Choices
          label="Orario"
          options={(days.find(([d]) => d === current)?.[1] ?? []).map((s) => ({ value: s.id, label: formatTime(s.startsAt) }))}
          value={value}
          onChange={onChange}
        />
      ) : null}
    </View>
  );
}
