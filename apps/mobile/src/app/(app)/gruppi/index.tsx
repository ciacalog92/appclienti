import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { routes, type OrgDetailDTO, type OrgKind } from '@bottega/shared';
import { errorMessage, post } from '../../../lib/api';
import { useOrgs } from '../../../lib/data';
import { refreshAfterChange } from '../../../lib/query';
import { space } from '../../../theme/tokens';
import { Button, Card, Choices, Field, Group, IconPerson, IconTile, ListRow, Pill, Screen, ScreenState, Section, Txt } from '../../../ui';

/** Famiglie e aziende di cui faccio parte; crea un gruppo o entra con un codice. */
export default function Gruppi() {
  const orgs = useOrgs();
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState<OrgKind>('family');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const create = useMutation({
    mutationFn: () => post<OrgDetailDTO>('/orgs', { kind, name: name.trim() }),
    onSuccess: async (org) => {
      await refreshAfterChange();
      setCreating(false);
      setName('');
      router.push(routes.org(org.id));
    },
  });
  const join = useMutation({
    mutationFn: () => post<OrgDetailDTO>('/invites/accept', { code: code.trim() }),
    onSuccess: async (org) => {
      await refreshAfterChange();
      setCode('');
      router.push(routes.org(org.id));
    },
  });

  if (!orgs.data) return <ScreenState error={orgs.error} onRetry={() => orgs.refetch()} />;

  return (
    <Screen onRefresh={() => orgs.refetch()} refreshing={orgs.isRefetching}>
      <Txt tone="secondary">
        Gestisci insieme i dispositivi di casa o dell’ufficio. Chi entra nel gruppo vede solo i dispositivi che gli assegni, e puoi decidere fino a che cifra approva i preventivi da solo.
      </Txt>

      {orgs.data.length ? (
        <Group>
          {orgs.data.map((o) => (
            <ListRow
              key={o.id}
              title={o.name}
              subtitle={`${o.kindLabel}, ${o.memberCount === 1 ? '1 persona' : `${o.memberCount} persone`}. Sei ${o.myRoleLabel.toLowerCase()}.`}
              left={
                <IconTile>
                  <IconPerson size={18} />
                </IconTile>
              }
              right={o.pendingApprovals ? <Pill kind="action" label={o.pendingApprovals === 1 ? '1 da approvare' : `${o.pendingApprovals} da approvare`} /> : undefined}
              onPress={() => router.push(routes.org(o.id))}
            />
          ))}
        </Group>
      ) : null}

      <Section title="Hai ricevuto un codice?">
        <Card style={{ gap: space.m }}>
          <Field
            label="Codice d’invito"
            hint="Otto caratteri, per esempio ABCD-2345. Vale 7 giorni e si usa una volta sola."
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={9}
          />
          {join.error ? <Txt tone="alert">{errorMessage(join.error)}</Txt> : null}
          <Button label="Entra nel gruppo" variant="secondary" disabled={code.replace('-', '').length !== 8} busy={join.isPending} onPress={() => join.mutate()} />
        </Card>
      </Section>

      {creating ? (
        <Section title="Nuovo gruppo">
          <Card style={{ gap: space.m }}>
            <Choices
              label="Tipo"
              options={[
                { value: 'family', label: 'Famiglia', detail: 'Per i dispositivi di casa' },
                { value: 'business', label: 'Azienda', detail: 'Per uno studio, un negozio, un ufficio' },
              ]}
              value={kind}
              onChange={setKind}
            />
            <Field label="Nome" value={name} onChangeText={setName} maxLength={80} placeholder={kind === 'family' ? 'Famiglia Rossi' : 'Studio Rossi'} />
            {create.error ? <Txt tone="alert">{errorMessage(create.error)}</Txt> : null}
            <Button label="Crea il gruppo" disabled={name.trim().length < 2} busy={create.isPending} onPress={() => create.mutate()} />
            <Button label="Annulla" variant="quiet" onPress={() => setCreating(false)} />
          </Card>
        </Section>
      ) : (
        <View style={{ gap: space.s }}>
          <Button label="Crea una famiglia o un’azienda" onPress={() => setCreating(true)} />
        </View>
      )}
    </Screen>
  );
}
