import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';
import {
  formatDate,
  formatEuro,
  MEMBERSHIP_ROLE_LABELS,
  routes,
  type MembershipRole,
  type OrgDetailDTO,
  type OrgInviteDTO,
  type OrgMemberDTO,
} from '@bottega/shared';
import { del, errorMessage, patch, post } from '../../../lib/api';
import { keys, useDevices, useOrg } from '../../../lib/data';
import { confirm } from '../../../lib/dialog';
import { queryClient, refreshAfterChange } from '../../../lib/query';
import { palette, space } from '../../../theme/tokens';
import { Button, Card, Choices, Field, Group, IconForCategory, IconTile, ListRow, Pill, Screen, ScreenState, Section, ToggleRow, Txt } from '../../../ui';

/** "150" o "150,50" → centesimi; vuoto → null (nessun limite). */
function parseEuro(text: string): number | null | 'invalid' {
  const t = text.trim().replace(/[\s\u20AC]/g, '').replace(',', '.');
  if (!t) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return 'invalid';
  return Math.round(Number(t) * 100);
}
const euroText = (cents: number | null) => (cents === null ? '' : String(cents / 100).replace('.', ','));

export default function Gruppo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useOrg(id);
  const myDevices = useDevices();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [created, setCreated] = useState<OrgInviteDTO | null>(null);
  const [budget, setBudget] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onMutate: () => setError(null),
    onSuccess: async (data) => {
      if (data && typeof data === 'object' && 'members' in data) queryClient.setQueryData(keys.org(id), data as OrgDetailDTO);
      await refreshAfterChange();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (!q.data) return <ScreenState error={q.error} onRetry={() => q.refetch()} />;
  const org = q.data;
  const pending = org.approvals.filter((a) => a.status === 'pending');
  const past = org.approvals.filter((a) => a.status !== 'pending').slice(0, 5);
  const me = org.members.find((m) => m.isMe);
  const inOrg = new Set(org.devices.map((d) => d.id));
  const addable = (myDevices.data ?? []).filter((d) => !inOrg.has(d.id));
  const budgetCents = org.monthlyBudgetCents;
  const spent = org.spentThisMonthCents ?? 0;

  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <View style={{ gap: space.xs }}>
        <Txt serif variant="h1">
          {org.name}
        </Txt>
        <Txt tone="secondary">
          {org.kindLabel}. Sei {org.myRoleLabel.toLowerCase()}
          {!org.isAdmin
            ? org.myPermissions.canApproveQuotes
              ? org.myPermissions.spendingLimitCents !== null
                ? `: approvi da solo i preventivi fino a ${formatEuro(org.myPermissions.spendingLimitCents)}.`
                : ': approvi da solo i preventivi.'
              : ': i preventivi li approva il titolare.'
            : '.'}
        </Txt>
      </View>
      {error ? (
        <Txt tone="alert" accessibilityRole="alert">
          {error}
        </Txt>
      ) : null}

      {pending.length || past.length ? (
        <Section title={org.isAdmin ? (pending.length ? 'Preventivi da approvare' : 'Approvazioni') : 'Le tue richieste'}>
          {pending.map((a) => (
            <Card key={a.id} style={{ gap: space.s }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.m }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt weight="600">{a.deviceModel}</Txt>
                  <Txt variant="small" tone="secondary">
                    {org.isAdmin ? `Chiesto da ${a.requestedByName}. ` : ''}
                    {a.reasonLabel}.
                  </Txt>
                </View>
                <Txt variant="h3" tone="gold">
                  {formatEuro(a.amountCents)}
                </Txt>
              </View>
              <Button label="Vedi il preventivo" variant="quiet" onPress={() => router.push(routes.repairQuote(a.repairId))} />
              {a.canDecide ? (
                <>
                  <Button
                    label={`Approva ${formatEuro(a.amountCents)}`}
                    busy={run.isPending}
                    onPress={async () => {
                      if (await confirm('Approvare il preventivo?', `Il tecnico procede con la riparazione del ${a.deviceModel} per ${formatEuro(a.amountCents)}, IVA inclusa.`, 'Approva'))
                        run.mutate(() => post(`/approvals/${a.id}/decision`, { decision: 'approve' }));
                    }}
                  />
                  <Button
                    label="Non approvare"
                    variant="secondary"
                    onPress={async () => {
                      if (await confirm('Non approvare?', `Avvisiamo ${a.requestedByName}. Il preventivo resta aperto: può rifiutarlo o parlarne con te.`, 'Non approvare', true))
                        run.mutate(() => post(`/approvals/${a.id}/decision`, { decision: 'reject' }));
                    }}
                  />
                </>
              ) : (
                <Pill kind="neutral" label={a.statusLabel} />
              )}
            </Card>
          ))}
          {past.length ? (
            <Group>
              {past.map((a) => (
                <ListRow key={a.id} title={a.deviceModel} subtitle={`${a.statusLabel}${a.decidedAt ? ` il ${formatDate(a.decidedAt)}` : ''}`} meta={formatEuro(a.amountCents)} onPress={() => router.push(routes.repair(a.repairId))} />
              ))}
            </Group>
          ) : null}
        </Section>
      ) : null}

      {org.isAdmin ? (
        <Section title="Budget mensile">
          <Card style={{ gap: space.s }}>
            {budgetCents !== null ? (
              <>
                <Txt>
                  {formatEuro(spent)} spesi su {formatEuro(budgetCents)} questo mese
                </Txt>
                <View
                  accessible
                  accessibilityRole="progressbar"
                  accessibilityValue={{ min: 0, max: budgetCents, now: Math.min(spent, budgetCents) }}
                  style={{ height: 8, borderRadius: 4, backgroundColor: palette.oroVelo, overflow: 'hidden' }}
                >
                  <View style={{ height: 8, width: `${Math.min(100, Math.round((spent / Math.max(budgetCents, 1)) * 100))}%`, backgroundColor: spent > budgetCents ? palette.siena : palette.oro }} />
                </View>
              </>
            ) : (
              <Txt tone="secondary">Nessun budget: i preventivi dei membri seguono solo i limiti personali. Spesa approvata questo mese: {formatEuro(spent)}.</Txt>
            )}
            {budget !== null ? (
              <>
                <Field label="Budget al mese, in euro" hint="Lascia vuoto per non avere un budget." value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />
                <Button
                  label="Salva il budget"
                  busy={run.isPending}
                  onPress={() => {
                    const cents = parseEuro(budget);
                    if (cents === 'invalid') return setError('Scrivi una cifra in euro, per esempio 300 o 300,50.');
                    run.mutate(async () => {
                      const r = await patch<OrgDetailDTO>(`/orgs/${org.id}`, { monthlyBudgetCents: cents });
                      setBudget(null);
                      return r;
                    });
                  }}
                />
              </>
            ) : (
              <Button label={budgetCents !== null ? 'Cambia il budget' : 'Imposta un budget'} variant="quiet" onPress={() => setBudget(euroText(budgetCents))} />
            )}
          </Card>
        </Section>
      ) : null}

      <Section title="Persone">
        <Group>
          {org.members.map((m) => (
            <MemberRow key={m.id} member={m} admin={org.isAdmin} open={editing === m.id} onToggle={() => setEditing(editing === m.id ? null : m.id)} />
          ))}
        </Group>
        {editing ? (
          <MemberEditor
            key={editing}
            member={org.members.find((m) => m.id === editing)!}
            kind={org.kind}
            iAmOwner={org.myRole === 'owner'}
            busy={run.isPending}
            onSave={(body) => run.mutate(() => patch(`/orgs/${org.id}/members/${editing}`, body))}
            onRemove={async (m) => {
              if (await confirm(`Togliere ${m.name} dal gruppo?`, 'Perde subito l’accesso ai dispositivi del gruppo. Le sue richieste in attesa vengono annullate.', 'Togli', true))
                run.mutate(async () => {
                  await del(`/orgs/${org.id}/members/${m.id}`);
                  setEditing(null);
                  return q.refetch().then((r) => r.data);
                });
            }}
          />
        ) : null}
      </Section>

      {org.isAdmin ? (
        <Section title="Inviti">
          {created?.code ? (
            <Card style={{ gap: space.s }} accessibilityLiveRegion="polite">
              <Txt weight="600">Codice per {created.label}</Txt>
              <Txt variant="display" tone="gold" selectable accessibilityLabel={`Codice ${created.code.split('').join(' ')}`}>
                {created.code}
              </Txt>
              <Txt variant="small" tone="secondary">
                Lo vedi solo adesso: mandalo alla persona invitata. Vale fino al {formatDate(created.expiresAt)} e si usa una volta sola.
              </Txt>
              <Button
                label="Condividi l’invito"
                onPress={() =>
                  Share.share({ message: `Ti invito in "${org.name}" sull’app Bottega Tech. Codice: ${created.code}${created.link ? `\n${created.link}` : ''}` }).catch(() => undefined)
                }
              />
              <Button label="Fatto" variant="quiet" onPress={() => setCreated(null)} />
            </Card>
          ) : null}
          {org.invites.length ? (
            <Group>
              {org.invites.map((i) => (
                <ListRow
                  key={i.id}
                  title={i.label}
                  subtitle={`${i.roleLabel}, invito valido fino al ${formatDate(i.expiresAt)}`}
                  right={<Txt tone="alert">Annulla</Txt>}
                  accessibilityHint="Annulla l’invito"
                  onPress={() => run.mutate(() => del(`/orgs/${org.id}/invites/${i.id}`).then(() => q.refetch().then((r) => r.data)))}
                />
              ))}
            </Group>
          ) : null}
          {inviting ? (
            <InviteForm
              kind={org.kind}
              iAmOwner={org.myRole === 'owner'}
              busy={run.isPending}
              onCancel={() => setInviting(false)}
              onCreate={(body) =>
                run.mutate(async () => {
                  const inv = await post<OrgInviteDTO>(`/orgs/${org.id}/invites`, body);
                  setCreated(inv);
                  setInviting(false);
                  return q.refetch().then((r) => r.data);
                })
              }
            />
          ) : (
            <Button label="Invita una persona" variant="secondary" onPress={() => setInviting(true)} />
          )}
        </Section>
      ) : null}

      <Section title="Dispositivi del gruppo">
        {org.devices.length ? (
          <Group>
            {org.devices.map((d) => (
              <View key={d.id}>
                <ListRow
                  title={d.model}
                  subtitle={d.assignedName ? `Usato da ${d.assignedName}` : 'Non assegnato'}
                  left={
                    <IconTile>
                      <IconForCategory category={d.category} size={18} />
                    </IconTile>
                  }
                  onPress={() => router.push(routes.device(d.id))}
                />
              </View>
            ))}
          </Group>
        ) : (
          <Txt tone="secondary">{org.isAdmin ? 'Aggiungi i tuoi dispositivi e assegnali alle persone del gruppo.' : 'Nessun dispositivo ti è stato assegnato.'}</Txt>
        )}
        {org.isAdmin && org.devices.length && org.members.length > 1 ? (
          <AssignDevices org={org} busy={run.isPending} onAssign={(deviceId, memberId) => run.mutate(() => patch(`/orgs/${org.id}/devices/${deviceId}`, { assignedMemberId: memberId }))} />
        ) : null}
        {org.isAdmin && addable.length ? (
          <Choices
            label="Aggiungi un tuo dispositivo"
            options={addable.map((d) => ({ value: d.id, label: d.nickname ?? d.model }))}
            value={null}
            onChange={(deviceId) => run.mutate(() => post(`/orgs/${org.id}/devices`, { deviceId }))}
          />
        ) : null}
      </Section>

      <Group>
        {org.devices
          .filter((d) => d.ownedByMe || org.myRole === 'owner')
          .map((d) => (
            <ListRow
              key={d.id}
              title={`Togli ${d.model} dal gruppo`}
              destructive
              onPress={() => run.mutate(() => del<OrgDetailDTO>(`/orgs/${org.id}/devices/${d.id}`))}
            />
          ))}
        {me && me.role !== 'owner' ? (
          <ListRow
            title="Esci dal gruppo"
            destructive
            onPress={async () => {
              if (!(await confirm('Uscire dal gruppo?', 'Non vedrai più i dispositivi del gruppo. I tuoi dispositivi escono con te.', 'Esci', true))) return;
              run.mutate(async () => {
                await del(`/orgs/${org.id}/members/${me.id}`);
                router.replace(routes.orgs());
              });
            }}
          />
        ) : null}
        {org.myRole === 'owner' ? (
          <ListRow
            title="Chiudi il gruppo"
            destructive
            onPress={async () => {
              if (!(await confirm('Chiudere il gruppo?', 'Tutte le persone escono e ogni dispositivo torna al suo proprietario. Non si può annullare.', 'Chiudi', true))) return;
              run.mutate(async () => {
                await del(`/orgs/${org.id}`);
                router.replace(routes.orgs());
              });
            }}
          />
        ) : null}
      </Group>
    </Screen>
  );
}

function MemberRow({ member: m, admin, open, onToggle }: { member: OrgMemberDTO; admin: boolean; open: boolean; onToggle: () => void }) {
  const rights =
    m.role === 'owner' || m.role === 'admin'
      ? 'Approva tutti i preventivi'
      : !m.canApproveQuotes
        ? 'I preventivi li approva il titolare'
        : m.spendingLimitCents !== null
          ? `Approva da solo fino a ${formatEuro(m.spendingLimitCents)}`
          : 'Approva da solo i preventivi';
  const editable = admin && m.role !== 'owner' && !m.isMe;
  return (
    <ListRow
      title={m.isMe ? `${m.name} (tu)` : m.name}
      subtitle={`${m.roleLabel}. ${rights}.`}
      right={editable ? <Txt tone="gold">{open ? 'Chiudi' : 'Modifica'}</Txt> : undefined}
      onPress={editable ? onToggle : undefined}
    />
  );
}

function MemberEditor({
  member,
  kind,
  iAmOwner,
  busy,
  onSave,
  onRemove,
}: {
  member: OrgMemberDTO;
  kind: OrgDetailDTO['kind'];
  iAmOwner: boolean;
  busy: boolean;
  onSave: (body: { role?: MembershipRole; canApproveQuotes: boolean; spendingLimitCents: number | null }) => void;
  onRemove: (m: OrgMemberDTO) => void;
}) {
  const [role, setRole] = useState<MembershipRole>(member.role);
  const [canApprove, setCanApprove] = useState(member.canApproveQuotes);
  const [limit, setLimit] = useState(euroText(member.spendingLimitCents));
  const [err, setErr] = useState<string | null>(null);
  const roles: MembershipRole[] = iAmOwner ? ['admin', kind === 'family' ? 'member' : 'employee'] : [kind === 'family' ? 'member' : 'employee'];
  return (
    <Card style={{ gap: space.m }}>
      <Txt variant="h3">{member.name}</Txt>
      {roles.length > 1 ? <Choices label="Ruolo" options={roles.map((r) => ({ value: r, label: MEMBERSHIP_ROLE_LABELS[r] }))} value={role} onChange={setRole} /> : null}
      {role !== 'admin' ? (
        <>
          <ToggleRow label="Può approvare i preventivi" detail="Altrimenti ogni preventivo arriva a te." value={canApprove} onChange={setCanApprove} />
          {canApprove ? (
            <Field label="Fino a, in euro" hint="Sopra questa cifra il preventivo arriva a te. Vuoto = nessun limite." value={limit} onChangeText={setLimit} keyboardType="decimal-pad" />
          ) : null}
        </>
      ) : (
        <Txt tone="secondary" variant="small">
          Un amministratore approva tutti i preventivi, invita persone e assegna i dispositivi.
        </Txt>
      )}
      {err ? <Txt tone="alert">{err}</Txt> : null}
      <Button
        label="Salva"
        busy={busy}
        onPress={() => {
          const cents = parseEuro(limit);
          if (cents === 'invalid') return setErr('Scrivi una cifra in euro, per esempio 150.');
          onSave({ ...(role !== member.role ? { role } : {}), canApproveQuotes: canApprove, spendingLimitCents: canApprove ? cents : null });
        }}
      />
      <Button label={`Togli ${member.name} dal gruppo`} variant="danger" onPress={() => onRemove(member)} />
    </Card>
  );
}

function InviteForm({
  kind,
  iAmOwner,
  busy,
  onCreate,
  onCancel,
}: {
  kind: OrgDetailDTO['kind'];
  iAmOwner: boolean;
  busy: boolean;
  onCreate: (body: { label: string; role: MembershipRole; canApproveQuotes: boolean; spendingLimitCents: number | null }) => void;
  onCancel: () => void;
}) {
  const base: MembershipRole = kind === 'family' ? 'member' : 'employee';
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<MembershipRole>(base);
  const [canApprove, setCanApprove] = useState(false);
  const [limit, setLimit] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card style={{ gap: space.m }}>
      <Field label="Chi inviti?" hint="Solo un promemoria per te, per esempio “Marco” o “Reception”." value={label} onChangeText={setLabel} maxLength={60} />
      {iAmOwner ? <Choices label="Ruolo" options={[base, 'admin' as const].map((r) => ({ value: r, label: MEMBERSHIP_ROLE_LABELS[r] }))} value={role} onChange={setRole} /> : null}
      {role !== 'admin' ? (
        <>
          <ToggleRow label="Può approvare i preventivi" value={canApprove} onChange={setCanApprove} />
          {canApprove ? <Field label="Fino a, in euro" hint="Vuoto = nessun limite." value={limit} onChangeText={setLimit} keyboardType="decimal-pad" /> : null}
        </>
      ) : null}
      {err ? <Txt tone="alert">{err}</Txt> : null}
      <Button
        label="Crea il codice d’invito"
        disabled={!label.trim()}
        busy={busy}
        onPress={() => {
          const cents = parseEuro(limit);
          if (cents === 'invalid') return setErr('Scrivi una cifra in euro, per esempio 150.');
          onCreate({ label: label.trim(), role, canApproveQuotes: canApprove, spendingLimitCents: canApprove ? cents : null });
        }}
      />
      <Button label="Annulla" variant="quiet" onPress={onCancel} />
    </Card>
  );
}

function AssignDevices({ org, busy, onAssign }: { org: OrgDetailDTO; busy: boolean; onAssign: (deviceId: string, memberId: string | null) => void }) {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const device = org.devices.find((d) => d.id === deviceId);
  return (
    <Card style={{ gap: space.m }}>
      <Choices label="Assegna un dispositivo" options={org.devices.map((d) => ({ value: d.id, label: d.model }))} value={deviceId} onChange={setDeviceId} />
      {device ? (
        <Choices
          label={`Chi usa ${device.model}?`}
          options={[{ value: 'none', label: 'Nessuno' }, ...org.members.map((m) => ({ value: m.id, label: m.isMe ? `${m.name} (tu)` : m.name }))]}
          value={device.assignedMemberId ?? 'none'}
          onChange={(v) => !busy && onAssign(device.id, v === 'none' ? null : v)}
        />
      ) : null}
    </Card>
  );
}
