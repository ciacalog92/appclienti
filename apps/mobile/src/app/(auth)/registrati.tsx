import { useState } from 'react';
import { View } from 'react-native';
import { CONSENT_LABELS, RegisterSchema, type AuthResultDTO } from '@bottega/shared';
import { errorMessage, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useMeta } from '../../lib/data';
import { deviceInfo } from '../../lib/device';
import { space } from '../../theme/tokens';
import { Button, Checkbox, Field, Screen, Section, Txt } from '../../ui';

type Errors = Partial<Record<'fullName' | 'email' | 'password' | 'terms', string>>;

export default function Registrati() {
  const { signIn } = useAuth();
  const meta = useMeta();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [ai, setAi] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    const termsVersion = meta.data?.termsVersion;
    const parsed = RegisterSchema.safeParse({
      fullName,
      email,
      password,
      device: deviceInfo(),
      consents: { marketing, aiProcessing: ai },
      acceptedTermsVersion: termsVersion ?? '',
    });
    const next: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const k = issue.path[0];
        if (k === 'fullName') next.fullName = 'Scrivi nome e cognome';
        if (k === 'email') next.email = issue.message;
        if (k === 'password') next.password = issue.message;
      }
    }
    if (!terms) next.terms = 'Per creare l’account accetta termini e informativa privacy.';
    setErrors(next);
    if (Object.keys(next).length || !parsed.success) return;
    setBusy(true);
    try {
      await signIn(await post<AuthResultDTO>('/auth/register', parsed.data, { auth: false }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: space.l }}>
        <Field label="Nome e cognome" value={fullName} onChangeText={setFullName} autoComplete="name" textContentType="name" error={errors.fullName} />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          error={errors.email}
        />
        <Field
          label="Password"
          hint="Almeno 10 caratteri, con lettere e numeri."
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          error={errors.password}
        />
      </View>

      <Section title="Consensi">
        <Checkbox
          checked={terms}
          onChange={setTerms}
          label="Accetto i termini di servizio e ho letto l’informativa privacy"
          detail={meta.data ? `Versione ${meta.data.termsVersion}. Obbligatorio.` : 'Obbligatorio.'}
        />
        {errors.terms ? <Txt tone="alert">{errors.terms}</Txt> : null}
        <Checkbox checked={marketing} onChange={setMarketing} label={CONSENT_LABELS.marketing.label} detail={`${CONSENT_LABELS.marketing.description} Facoltativo.`} />
        <Checkbox checked={ai} onChange={setAi} label={CONSENT_LABELS.ai_processing.label} detail={`${CONSENT_LABELS.ai_processing.description} Facoltativo.`} />
        <Txt variant="small" tone="tertiary">
          Puoi cambiare i consensi facoltativi quando vuoi da Profilo, Privacy e consensi.
        </Txt>
      </Section>

      {error ? (
        <Txt tone="alert" accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
      <Button label="Crea account" busy={busy} onPress={submit} />
    </Screen>
  );
}
