import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { routes } from '@bottega/shared';
import { errorMessage } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { APP_VERSION } from '../../../lib/config';
import { useMeta } from '../../../lib/data';
import { confirm } from '../../../lib/dialog';
import { space } from '../../../theme/tokens';
import { Button, ListRow, Pill, Screen, Section, Txt } from '../../../ui';

export default function Profilo() {
  const { user, signOut, signOutEverywhere } = useAuth();
  const meta = useMeta();
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const links = [
    { title: 'Piani di assistenza', subtitle: 'Il tuo piano, benefici e rinnovo', to: routes.plans() },
    { title: 'Documenti', subtitle: 'Ricevute, garanzie e contratti', to: routes.documents() },
    { title: 'Notifiche', subtitle: 'Avvisi ricevuti', to: routes.notifications() },
    { title: 'Accessibilità', subtitle: user.seniorMode ? 'Testo grande attivo' : 'Testo e pulsanti più grandi', to: '/impostazioni/accessibilita' },
    { title: 'Numero di telefono', subtitle: user.phone ? (user.phoneVerified ? `${user.phone}, verificato` : `${user.phone}, da verificare`) : 'Da aggiungere', to: '/impostazioni/telefono' },
    { title: 'Privacy e consensi', subtitle: 'Consensi, esportazione dati, eliminazione account', to: routes.privacy() },
    { title: 'Sessioni attive', subtitle: 'Dispositivi con cui hai effettuato l’accesso', to: '/impostazioni/sessioni' },
  ];

  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <Txt serif variant="h1">
          {user.fullName}
        </Txt>
        <Txt tone="secondary">{user.email}</Txt>
        {user.identities.length ? <Txt variant="small" tone="tertiary">Collegato a {user.identities.map((i) => (i === 'apple' ? 'Apple' : 'Google')).join(' e ')}</Txt> : null}
      </View>

      <View>
        {links.map((l, i) => (
          <ListRow key={l.to} title={l.title} subtitle={l.subtitle} onPress={() => router.push(l.to)} last={i === links.length - 1} />
        ))}
      </View>

      {meta.data?.demoMode ? (
        <Section title="Prova le notifiche">
          <Txt tone="secondary">Simula le azioni del negozio, come farebbe il gestionale: avanzare una riparazione, rispondere in chat, inviare i promemoria.</Txt>
          <View style={{ flexDirection: 'row' }}>
            <Pill label="Solo demo" kind="demo" />
          </View>
          <Button label="Apri gli strumenti demo" variant="secondary" onPress={() => router.push('/demo')} />
        </Section>
      ) : null}

      <Section title="Uscita">
        <Button
          label="Esci"
          variant="secondary"
          onPress={async () => {
            if (await confirm('Uscire?', 'Su questo telefono non riceverai più notifiche finché non accedi di nuovo.', 'Esci')) await signOut();
          }}
        />
        <Button
          label="Esci da tutti i dispositivi"
          variant="danger"
          onPress={async () => {
            if (!(await confirm('Uscire ovunque?', 'Chiudiamo l’accesso su tutti i telefoni, tablet e browser, compreso questo.', 'Esci ovunque', true))) return;
            try {
              await signOutEverywhere();
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        />
        {error ? <Txt tone="alert">{error}</Txt> : null}
      </Section>

      <View style={{ gap: space.s }}>
        {meta.data ? (
          <Txt variant="small" tone="tertiary">
            {meta.data.disclaimer}
          </Txt>
        ) : null}
        <Txt variant="small" tone="tertiary">
          Versione {APP_VERSION}
        </Txt>
      </View>
    </Screen>
  );
}
