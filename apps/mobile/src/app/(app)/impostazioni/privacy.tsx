import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { formatDate, type ConsentDTO, type ConsentKind, type OtpChallengeDTO } from '@bottega/shared';
import { del, errorMessage, get, post, put } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { keys, useConsents } from '../../../lib/data';
import { space } from '../../../theme/tokens';
import { Button, ErrorNote, Field, Loading, Screen, Section, Slip, ToggleRow, Txt } from '../../../ui';

export default function Privacy() {
  const qc = useQueryClient();
  const consents = useConsents();
  const update = useMutation({
    mutationFn: (input: { kind: ConsentKind; granted: boolean }) => put<ConsentDTO[]>('/me/consents', input),
    onSuccess: (list) => qc.setQueryData(keys.consents, list),
  });

  return (
    <Screen>
      <Section title="Consensi">
        <Txt tone="secondary">Ogni consenso è separato e puoi cambiarlo quando vuoi. Gli avvisi su riparazioni e pagamenti non sono pubblicità.</Txt>
        {consents.isPending ? <Loading /> : null}
        {consents.error ? <ErrorNote error={consents.error} onRetry={() => consents.refetch()} /> : null}
        {consents.data?.map((c) => (
          <ToggleRow
            key={c.kind}
            label={c.label}
            detail={`${c.description}${c.updatedAt ? ` Aggiornato il ${formatDate(c.updatedAt)}.` : ''}`}
            value={c.granted}
            disabled={update.isPending}
            onChange={(granted) => update.mutate({ kind: c.kind, granted })}
          />
        ))}
        {update.error ? <Txt tone="alert">{errorMessage(update.error)}</Txt> : null}
      </Section>

      <ExportData />
      <DeleteAccount />
    </Screen>
  );
}

function ExportData() {
  const exp = useMutation({
    mutationFn: () => get<Record<string, unknown>>('/me/export'),
    onSuccess: async (data) => {
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'bottega-tech-dati-personali.json';
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ title: 'I miei dati Bottega Tech', message: json });
      }
    },
  });
  return (
    <Section title="I tuoi dati">
      <Txt tone="secondary">Scarica in un file tutti i dati che conserviamo su di te: profilo, dispositivi, riparazioni, consensi.</Txt>
      <Button label="Esporta i miei dati" variant="secondary" busy={exp.isPending} onPress={() => exp.mutate()} />
      {exp.error ? <Txt tone="alert">{errorMessage(exp.error)}</Txt> : null}
    </Section>
  );
}

function DeleteAccount() {
  const { user, forget } = useAuth();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<OtpChallengeDTO | null>(null);
  const [code, setCode] = useState('');

  const requestCode = useMutation({
    mutationFn: () => post<OtpChallengeDTO>('/me/reauth-code'),
    onSuccess: setChallenge,
  });
  const remove = useMutation({
    mutationFn: () =>
      del('/me', {
        confirm: word.trim(),
        ...(user?.hasPassword ? { password } : { otpChallengeId: challenge?.challengeId, otpCode: code }),
      }),
    onSuccess: () => forget(),
  });
  if (!user) return null;
  const verified = user.hasPassword ? password.length > 0 : !!challenge && code.length === 6;

  return (
    <Section title="Elimina l’account">
      <Txt tone="secondary">
        Cancelliamo profilo, dati dei dispositivi, chat e notifiche. Annulliamo le prenotazioni future e disdiciamo i piani attivi. Fatture e ricevute restano solo per gli obblighi fiscali.
      </Txt>
      {!open ? (
        <Button label="Elimina il mio account" variant="danger" onPress={() => setOpen(true)} />
      ) : (
        <Slip style={{ gap: space.l }}>
          <Txt tone="ink" weight="600">
            Per confermare scrivi ELIMINA
          </Txt>
          <View style={{ gap: space.l }}>
            <Field label="Conferma" value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} />
            {user.hasPassword ? (
              <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
            ) : challenge ? (
              <Field
                label={`Codice inviato a ${challenge.destinationMasked}${challenge.demoCode ? ` (demo: ${challenge.demoCode})` : ''}`}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
              />
            ) : (
              <Button label="Ricevi un codice via email" variant="ink" busy={requestCode.isPending} onPress={() => requestCode.mutate()} />
            )}
          </View>
          {remove.error || requestCode.error ? <Txt tone="inkAlert">{errorMessage(remove.error ?? requestCode.error)}</Txt> : null}
          <Button label="Elimina definitivamente" variant="ink" disabled={word.trim() !== 'ELIMINA' || !verified} busy={remove.isPending} onPress={() => remove.mutate()} />
          <Button label="Annulla" variant="ink" onPress={() => setOpen(false)} />
        </Slip>
      )}
    </Section>
  );
}
