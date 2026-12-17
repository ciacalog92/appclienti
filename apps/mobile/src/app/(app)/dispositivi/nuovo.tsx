import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DEVICE_CATEGORIES, DEVICE_CATEGORY_LABELS, DeviceCreateSchema, routes, type DeviceCategory, type DeviceDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { refreshAfterChange } from '../../../lib/query';
import { space } from '../../../theme/tokens';
import { Button, Checkbox, Choices, Field, Screen, Section, Txt } from '../../../ui';

const SERIAL_HINT: Record<DeviceCategory, string> = {
  iphone: 'Impostazioni, Generali, Info. Lo cifriamo e lo mostriamo solo in parte.',
  ipad: 'Impostazioni, Generali, Info. Lo cifriamo e lo mostriamo solo in parte.',
  mac: 'Menu Apple, Informazioni su questo Mac. Lo cifriamo e lo mostriamo solo in parte.',
  watch: 'App Watch sull’iPhone, Generali, Info. Lo cifriamo e lo mostriamo solo in parte.',
};

export default function NuovoDispositivo() {
  const [category, setCategory] = useState<DeviceCategory>('iphone');
  const [model, setModel] = useState('');
  const [capacity, setCapacity] = useState('');
  const [color, setColor] = useState('');
  const [nickname, setNickname] = useState('');
  const [serial, setSerial] = useState('');
  const [imei, setImei] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const create = useMutation({
    mutationFn: (body: unknown) => post<DeviceDTO>('/devices', body),
    onSuccess: async (d) => {
      await refreshAfterChange();
      router.replace(routes.device(d.id));
    },
  });

  const submit = () => {
    const input = {
      category,
      model,
      capacityGb: capacity ? Number(capacity.replace(/\D/g, '')) : undefined,
      color: color || undefined,
      nickname: nickname || undefined,
      serial: serial || undefined,
      imei: imei || undefined,
      purchaseDate: purchaseDate || undefined,
      isPrimary: isPrimary || undefined,
    };
    const parsed = DeviceCreateSchema.safeParse(input);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const k = String(i.path[0]);
        next[k] = k === 'model' ? 'Scrivi il modello, per esempio iPhone 13' : k === 'purchaseDate' ? 'Usa il formato AAAA-MM-GG' : i.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    create.mutate(input);
  };

  return (
    <Screen>
      <Choices
        label="Tipo di dispositivo"
        options={DEVICE_CATEGORIES.map((c) => ({ value: c, label: DEVICE_CATEGORY_LABELS[c] }))}
        value={category}
        onChange={setCategory}
      />
      <View style={{ gap: space.l }}>
        <Field label="Modello" placeholder="Per esempio iPhone 13" value={model} onChangeText={setModel} error={errors.model} />
        <Field label="Capacità in GB (facoltativo)" keyboardType="number-pad" value={capacity} onChangeText={setCapacity} error={errors.capacityGb} />
        <Field label="Colore (facoltativo)" value={color} onChangeText={setColor} />
        <Field label="Come lo chiami (facoltativo)" placeholder="Per esempio Telefono di mamma" value={nickname} onChangeText={setNickname} />
      </View>
      <Section title="Identificativi">
        <Txt tone="secondary">Facoltativi. Servono al negozio per riconoscere il dispositivo e verificare la garanzia.</Txt>
        <Field label="Numero di serie" hint={SERIAL_HINT[category]} autoCapitalize="characters" autoCorrect={false} value={serial} onChangeText={setSerial} error={errors.serial} />
        {category === 'iphone' || category === 'ipad' ? (
          <Field label="IMEI" hint="Componi *#06# per vederlo. Anche questo resta cifrato." keyboardType="number-pad" value={imei} onChangeText={setImei} error={errors.imei} />
        ) : null}
        <Field label="Data di acquisto" placeholder="AAAA-MM-GG" value={purchaseDate} onChangeText={setPurchaseDate} error={errors.purchaseDate} />
      </Section>
      <Checkbox checked={isPrimary} onChange={setIsPrimary} label="È il mio dispositivo principale" detail="Compare per primo nella Home." />
      {create.error ? <Txt tone="alert">{errorMessage(create.error)}</Txt> : null}
      <Button label="Aggiungi dispositivo" busy={create.isPending} onPress={submit} />
    </Screen>
  );
}
