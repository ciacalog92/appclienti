import { useState } from 'react';
import { View } from 'react-native';
import type { AuthResultDTO, OtpChallengeDTO, OtpChannel } from '@bottega/shared';
import { errorMessage, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useFeatures } from '../../lib/data';
import { deviceInfo } from '../../lib/device';
import { space } from '../../theme/tokens';
import { Button, Choices, Field, Screen, Slip, Txt } from '../../ui';

/** Accesso senza password: codice di 6 cifre via SMS o email. */
export default function Codice() {
  const { signIn } = useAuth();
  const features = useFeatures();
  const [channel, setChannel] = useState<OtpChannel>('email');
  const [destination, setDestination] = useState('');
  const [challenge, setChallenge] = useState<OtpChallengeDTO | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = async () => {
    setBusy(true);
    setError(null);
    try {
      setChallenge(await post<OtpChallengeDTO>('/auth/otp/request', { channel, destination, purpose: 'login' }, { auth: false }));
      setCode('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(await post<AuthResultDTO>('/auth/otp/verify', { challengeId: challenge.challengeId, code, device: deviceInfo() }, { auth: false }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!challenge)
    return (
      <Screen>
        {features.smsVerification ? (
          <Choices
            label="Dove vuoi ricevere il codice?"
            options={[
              { value: 'email', label: 'Email' },
              { value: 'sms', label: 'SMS' },
            ]}
            value={channel}
            onChange={(v) => {
              setChannel(v);
              setDestination('');
            }}
          />
        ) : (
          <Txt tone="secondary">Ti mandiamo un codice via email: scrivi l’indirizzo con cui ti sei registrato.</Txt>
        )}
        <Field
          label={channel === 'email' ? 'Email' : 'Numero di cellulare'}
          hint={channel === 'sms' ? 'Funziona con il numero verificato nel tuo profilo.' : undefined}
          value={destination}
          onChangeText={setDestination}
          autoCapitalize="none"
          keyboardType={channel === 'email' ? 'email-address' : 'phone-pad'}
          autoComplete={channel === 'email' ? 'email' : 'tel'}
          textContentType={channel === 'email' ? 'emailAddress' : 'telephoneNumber'}
        />
        {error ? <Txt tone="alert">{error}</Txt> : null}
        <Button label="Invia il codice" busy={busy} disabled={destination.trim().length < 3} onPress={request} />
      </Screen>
    );

  return (
    <Screen>
      <Txt variant="lead">Abbiamo inviato un codice di 6 cifre a {challenge.destinationMasked}.</Txt>
      {challenge.demoCode ? (
        <Slip accessible accessibilityLabel={`Codice di prova: ${challenge.demoCode.split('').join(' ')}`}>
          <Txt tone="inkMuted" variant="small">
            Versione dimostrativa: nessun messaggio parte davvero. Codice di prova:
          </Txt>
          <Txt tone="ink" variant="h2" tabular style={{ letterSpacing: 6 }}>
            {challenge.demoCode}
          </Txt>
        </Slip>
      ) : null}
      <View style={{ gap: space.l }}>
        <Field
          label="Codice"
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          onSubmitEditing={verify}
        />
        {error ? <Txt tone="alert">{error}</Txt> : null}
        <Button label="Accedi" busy={busy} disabled={code.length !== 6} onPress={verify} />
        <Button label="Invia un nuovo codice" variant="quiet" onPress={request} />
        <Button label="Cambia email o numero" variant="quiet" onPress={() => setChallenge(null)} />
      </View>
    </Screen>
  );
}
