import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { formatDateTime } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { useTicket } from '../../../lib/data';
import { refreshAfterChange } from '../../../lib/query';
import { palette, radius, space } from '../../../theme/tokens';
import { Button, Choices, Field, Pill, Screen, ScreenState, Txt } from '../../../ui';

export default function Conversazione() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useTicket(id);
  const [body, setBody] = useState('');
  const [rating, setRating] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: () => post(`/tickets/${id}/messages`, { body: body.trim() }),
    onSuccess: () => {
      setBody('');
      return refreshAfterChange();
    },
  });
  const rate = useMutation({
    mutationFn: () => post(`/tickets/${id}/rating`, { rating: Number(rating) }),
    onSuccess: () => refreshAfterChange(),
  });

  if (!q.data) return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  const t = q.data;
  const closed = t.status === 'closed';

  return (
    <Screen
      footer={
        closed ? undefined : (
          <>
            <Field label="Il tuo messaggio" value={body} onChangeText={setBody} multiline maxLength={4000} hint="Non inviare password, codici o dati della carta." />
            <Button label="Invia" busy={send.isPending} disabled={!body.trim()} onPress={() => send.mutate()} />
            {send.error ? <Txt tone="alert">{errorMessage(send.error)}</Txt> : null}
          </>
        )
      }
    >
      <View style={{ gap: space.s }}>
        <Txt serif variant="h2">
          {t.subject}
        </Txt>
        <Pill label={t.statusLabel} />
      </View>

      <View accessibilityRole="list" style={{ gap: space.m }}>
        {t.messages.map((m) => {
          const mine = m.authorKind === 'customer';
          const system = m.authorKind === 'system';
          return (
            <View
              key={m.id}
              accessible
              accessibilityLabel={`${mine ? 'Tu' : m.authorName}, ${formatDateTime(m.createdAt)}: ${m.body}`}
              style={{
                alignSelf: system ? 'center' : mine ? 'flex-end' : 'flex-start',
                maxWidth: system ? '100%' : '88%',
                gap: space.xs,
                padding: space.m,
                borderRadius: radius.carta,
                backgroundColor: system ? 'transparent' : mine ? palette.oroVelo : palette.carta,
                borderBottomRightRadius: mine ? space.xs : radius.carta,
                borderBottomLeftRadius: mine ? radius.carta : space.xs,
                borderWidth: system ? 0 : 0.5,
                borderColor: palette.filetto,
              }}
            >
              <Txt variant="small" weight="600" tone={mine || system ? 'secondary' : 'inkGold'}>
                {mine ? 'Tu' : m.authorName}, {formatDateTime(m.createdAt)}
              </Txt>
              <Txt tone={mine ? 'primary' : system ? 'secondary' : 'ink'}>{m.body}</Txt>
            </View>
          );
        })}
      </View>

      {closed && t.rating == null ? (
        <View style={{ gap: space.m }}>
          <Choices
            label="Com’è andata? Il tuo voto da 1 a 5"
            options={['1', '2', '3', '4', '5'].map((v) => ({ value: v, label: v }))}
            value={rating}
            onChange={setRating}
          />
          <Button label="Invia il voto" variant="secondary" disabled={!rating} busy={rate.isPending} onPress={() => rate.mutate()} />
        </View>
      ) : null}
      {closed && t.rating != null ? <Txt tone="secondary">Grazie: hai dato {t.rating} su 5.</Txt> : null}
    </Screen>
  );
}
