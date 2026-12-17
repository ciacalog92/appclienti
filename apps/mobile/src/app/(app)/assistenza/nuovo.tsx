import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { TICKET_CATEGORIES, TICKET_CATEGORY_LABELS, routes, type TicketCategory, type TicketDetailDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { refreshAfterChange } from '../../../lib/query';
import { Button, Choices, Field, Screen, Txt } from '../../../ui';

export default function NuovaRichiesta() {
  const params = useLocalSearchParams<{ repairId?: string; deviceId?: string }>();
  const [category, setCategory] = useState<TicketCategory>(params.repairId ? 'repair' : 'device_help');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const create = useMutation({
    mutationFn: () =>
      post<TicketDetailDTO>('/tickets', {
        subject: subject.trim(),
        category,
        message: message.trim(),
        repairId: params.repairId,
        deviceId: params.deviceId,
      }),
    onSuccess: async (t) => {
      await refreshAfterChange();
      router.replace(routes.ticket(t.id));
    },
  });

  return (
    <Screen>
      <Choices
        label="Argomento"
        options={TICKET_CATEGORIES.map((c) => ({ value: c, label: TICKET_CATEGORY_LABELS[c] }))}
        value={category}
        onChange={setCategory}
      />
      <Field label="Oggetto" value={subject} onChangeText={setSubject} maxLength={120} />
      <Field
        label="Messaggio"
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={4000}
        hint="Non scrivere password, codici di sblocco, codici OTP o dati della carta."
      />
      {create.error ? <Txt tone="alert">{errorMessage(create.error)}</Txt> : null}
      <Button label="Invia la richiesta" busy={create.isPending} disabled={!subject.trim() || !message.trim()} onPress={() => create.mutate()} />
    </Screen>
  );
}
