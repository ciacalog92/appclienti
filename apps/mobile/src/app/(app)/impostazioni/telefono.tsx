import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { PhoneSchema, type MeDTO, type OtpChallengeDTO } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { space } from '../../../theme/tokens';
import { Button, Field, Screen, Slip, Txt } from '../../../ui';

export default function Telefono() {
  const { user, setUser } = useAuth();
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<OtpChallengeDTO | null>(null);
  const [code, setCode] = useState('');

  const start = useMutation({
    mutationFn: (p: string) => post<OtpChallengeDTO>('/me/phone', { phone: p }),
    onSuccess: setChallenge,
  });
  const verify = useMutation({
    mutationFn: () => post<MeDTO>('/me/phone/verify', { challengeId: challenge?.challengeId, code }),
    onSuccess: (me) => {
      setUser(me);
      router.back();
    },
  });

  if (!challenge)
    return (
      <Screen>
        <Txt tone="secondary">Lo usiamo per l’accesso con SMS e, se una notifica non arriva, per avvisarti che la riparazione è pronta.</Txt>
        <Field
          label="Numero di cellulare"
          hint="Per esempio 333 123 4567. Per numeri esteri aggiungi il prefisso."
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          error={phoneError}
        />
        {start.error ? <Txt tone="alert">{errorMessage(start.error)}</Txt> : null}
        <Button
          label="Invia il codice di verifica"
          busy={start.isPending}
          onPress={() => {
            const parsed = PhoneSchema.safeParse(phone);
            if (!parsed.success) return setPhoneError(parsed.error.issues[0]?.message ?? 'Numero non valido');
            setPhoneError(null);
            start.mutate(parsed.data);
          }}
        />
      </Screen>
    );

  return (
    <Screen>
      <Txt variant="lead">Codice inviato a {challenge.destinationMasked}.</Txt>
      {challenge.demoCode ? (
        <Slip style={{ gap: space.xs }}>
          <Txt tone="inkMuted" variant="small">
            Versione dimostrativa: nessun SMS parte davvero. Codice di prova:
          </Txt>
          <Txt tone="ink" variant="h2" tabular style={{ letterSpacing: 6 }}>
            {challenge.demoCode}
          </Txt>
        </Slip>
      ) : null}
      <Field
        label="Codice"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={6}
      />
      {verify.error ? <Txt tone="alert">{errorMessage(verify.error)}</Txt> : null}
      <Button label="Verifica" busy={verify.isPending} disabled={code.length !== 6} onPress={() => verify.mutate()} />
      <Button label="Cambia numero" variant="quiet" onPress={() => setChallenge(null)} />
    </Screen>
  );
}
