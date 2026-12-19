import {
  APPROVAL_STATUS_LABELS,
  MEMBERSHIP_ROLE_LABELS,
  REPAIR_OPEN_STATUSES,
  ORG_KIND_LABELS,
  routes,
  toDeepLink,
  type ApprovalDecisionInput,
  type ApprovalDTO,
  type MemberUpdateInput,
  type OrgCreateInput,
  type OrgDetailDTO,
  type OrgInviteDTO,
  type OrgInviteInput,
  type OrgSummaryDTO,
  type OrgUpdateInput,
} from '@bottega/shared';
import type { ApprovalRow, MembershipRow, OrganizationRow } from '../infra/store/schema';
import { hmacHex, pickupCode, uuid } from '../lib/crypto';
import { BadRequest, Conflict, NotFound, RateLimited } from '../lib/errors';
import { DAY } from '../lib/time';
import { audit } from './audit';
import { APPROVAL_REASON_LABELS, isAdminRole, spentThisMonth } from './budget';
import { nowIso, type Actor, type Ctx } from './context';
import { notify } from './notifications';
import { applyQuoteDecision, currentQuote } from './quotes';

/**
 * Famiglie e aziende (PROGETTO §2.6). Un utente entra in un gruppo solo con un
 * codice d'invito monouso (valido 7 giorni, salvato come hash): nessuna email o
 * numero di terzi viene raccolto. Fuori dal gruppo i dati rispondono 404.
 */

const INVITE_TTL = 7 * DAY;
const MAX_MEMBERS = { family: 8, business: 50 } as const;
const MAX_OWNED = { family: 1, business: 3 } as const;
const MAX_OPEN_INVITES = 10;

const codeHash = (ctx: Ctx, code: string) => hmacHex(ctx.config.linkSigningSecret, `invite:${code.replace('-', '').toUpperCase()}`);

async function displayName(ctx: Ctx, userId: string): Promise<string> {
  const u = await ctx.store.table('users').get(userId);
  if (!u || u.deleted_at) return 'Account eliminato';
  return u.full_name.trim() || 'Membro';
}

/** Membro attivo del gruppo, altrimenti 404. */
async function requireMember(ctx: Ctx, actor: Actor, orgId: string): Promise<{ org: OrganizationRow; me: MembershipRow }> {
  const org = await ctx.store.table('organizations').get(orgId);
  const me = org ? await ctx.store.table('memberships').findOne({ org_id: org.id, user_id: actor.userId, status: 'active' }) : null;
  if (!org || !me) throw NotFound('Gruppo non trovato');
  return { org, me };
}

/** Titolare o amministratore; un membro semplice riceve 404 come per i dati altrui. */
async function requireAdmin(ctx: Ctx, actor: Actor, orgId: string) {
  const r = await requireMember(ctx, actor, orgId);
  if (!isAdminRole(r.me.role)) throw NotFound('Gruppo non trovato');
  return r;
}

async function summary(ctx: Ctx, org: OrganizationRow, me: MembershipRow): Promise<OrgSummaryDTO> {
  const admin = isAdminRole(me.role);
  return {
    id: org.id,
    kind: org.kind,
    kindLabel: ORG_KIND_LABELS[org.kind],
    name: org.name,
    myRole: me.role,
    myRoleLabel: MEMBERSHIP_ROLE_LABELS[me.role],
    isAdmin: admin,
    memberCount: await ctx.store.table('memberships').count({ org_id: org.id, status: 'active' }),
    pendingApprovals: admin ? await ctx.store.table('approval_requests').count({ org_id: org.id, status: 'pending' }) : 0,
  };
}

export async function listOrgs(ctx: Ctx, actor: Actor): Promise<OrgSummaryDTO[]> {
  const mine = await ctx.store.table('memberships').findMany({ user_id: actor.userId, status: 'active' }, { orderBy: 'created_at' });
  const out: OrgSummaryDTO[] = [];
  for (const m of mine) {
    const org = await ctx.store.table('organizations').get(m.org_id);
    if (org) out.push(await summary(ctx, org, m));
  }
  return out;
}

export async function createOrg(ctx: Ctx, actor: Actor, input: OrgCreateInput): Promise<OrgDetailDTO> {
  const owned = await ctx.store.table('organizations').count({ owner_user_id: actor.userId, kind: input.kind });
  if (owned >= MAX_OWNED[input.kind]) {
    throw Conflict(input.kind === 'family' ? 'Hai già una famiglia: puoi invitare lì le altre persone.' : 'Hai raggiunto il numero massimo di aziende.');
  }
  const now = nowIso(ctx);
  const org = await ctx.store.table('organizations').insert({
    id: uuid(),
    kind: input.kind,
    name: input.name,
    owner_user_id: actor.userId,
    monthly_budget_cents: null,
    created_at: now,
  });
  await ctx.store.table('memberships').insert({
    id: uuid(),
    org_id: org.id,
    user_id: actor.userId,
    role: 'owner',
    status: 'active',
    can_approve_quotes: true,
    spending_limit_cents: null,
    created_at: now,
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'org.created', entity: 'organization', entityId: org.id, meta: { kind: org.kind } });
  return getOrg(ctx, actor, org.id);
}

async function toApprovalDTO(ctx: Ctx, a: ApprovalRow, viewer: MembershipRow): Promise<ApprovalDTO> {
  const repair = await ctx.store.table('repairs').get(a.repair_id);
  const device = repair ? await ctx.store.table('devices').get(repair.device_id) : null;
  return {
    id: a.id,
    status: a.status,
    statusLabel: APPROVAL_STATUS_LABELS[a.status],
    reasonLabel: APPROVAL_REASON_LABELS[a.reason],
    amountCents: a.amount_cents,
    repairId: a.repair_id,
    repairCode: repair?.code ?? '',
    deviceModel: device?.model ?? 'Dispositivo',
    requestedByName: await displayName(ctx, a.requested_by_user_id),
    note: a.note,
    createdAt: a.created_at,
    decidedAt: a.decided_at,
    canDecide: a.status === 'pending' && isAdminRole(viewer.role),
  };
}

export async function getOrg(ctx: Ctx, actor: Actor, orgId: string): Promise<OrgDetailDTO> {
  const { org, me } = await requireMember(ctx, actor, orgId);
  const admin = isAdminRole(me.role);
  const s = ctx.store;
  const memberships = await s.table('memberships').findMany({ org_id: org.id, status: 'active' }, { orderBy: 'created_at' });
  const names = new Map<string, string>();
  for (const m of memberships) names.set(m.user_id, await displayName(ctx, m.user_id));

  const devices = (await s.table('devices').findMany({ org_id: org.id, archived_at: null })).filter((d) => admin || d.assigned_user_id === actor.userId);
  const approvals = admin
    ? await s.table('approval_requests').findMany({ org_id: org.id }, { orderBy: 'created_at', desc: true, limit: 30 })
    : await s.table('approval_requests').findMany({ org_id: org.id, requested_by_user_id: actor.userId }, { orderBy: 'created_at', desc: true, limit: 30 });
  const invites = admin
    ? (await s.table('org_invites').findMany({ org_id: org.id, accepted_at: null, revoked_at: null }, { orderBy: 'created_at' })).filter((i) => new Date(i.expires_at) > ctx.clock.now())
    : [];
  const byUser = new Map(memberships.map((m) => [m.user_id, m]));

  return {
    ...(await summary(ctx, org, me)),
    monthlyBudgetCents: org.monthly_budget_cents,
    spentThisMonthCents: admin ? await spentThisMonth(ctx, org.id) : null,
    members: memberships.map((m) => ({
      id: m.id,
      name: names.get(m.user_id)!,
      role: m.role,
      roleLabel: MEMBERSHIP_ROLE_LABELS[m.role],
      canApproveQuotes: isAdminRole(m.role) || m.can_approve_quotes,
      spendingLimitCents: isAdminRole(m.role) ? null : m.spending_limit_cents,
      isMe: m.user_id === actor.userId,
      joinedAt: m.created_at,
    })),
    invites: invites.map((i) => ({ id: i.id, label: i.label, role: i.role, roleLabel: MEMBERSHIP_ROLE_LABELS[i.role], expiresAt: i.expires_at, code: null, link: null })),
    devices: devices.map((d) => {
      const assigned = d.assigned_user_id ? byUser.get(d.assigned_user_id) : undefined;
      return {
        id: d.id,
        model: d.nickname ?? d.model,
        category: d.category,
        assignedMemberId: assigned?.id ?? null,
        assignedName: assigned ? names.get(assigned.user_id)! : null,
        ownedByMe: d.owner_user_id === actor.userId,
      };
    }),
    approvals: await Promise.all(approvals.map((a) => toApprovalDTO(ctx, a, me))),
    myPermissions: { canApproveQuotes: admin || me.can_approve_quotes, spendingLimitCents: admin ? null : me.spending_limit_cents },
  };
}

export async function updateOrg(ctx: Ctx, actor: Actor, orgId: string, input: OrgUpdateInput): Promise<OrgDetailDTO> {
  const { org } = await requireAdmin(ctx, actor, orgId);
  const patch: Partial<OrganizationRow> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.monthlyBudgetCents !== undefined) patch.monthly_budget_cents = input.monthlyBudgetCents;
  if (Object.keys(patch).length) {
    await ctx.store.table('organizations').update(org.id, patch);
    await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'org.updated', entity: 'organization', entityId: org.id, meta: { ...patch } });
  }
  return getOrg(ctx, actor, org.id);
}


/**
 * Sposta un dispositivo dentro o fuori da un gruppo. Le riparazioni ancora aperte
 * seguono il dispositivo (limiti, budget e visibilità si applicano a quelle).
 */
async function setDeviceOrg(ctx: Ctx, deviceId: string, orgId: string | null, assignedUserId: string | null): Promise<void> {
  await ctx.store.table('devices').update(deviceId, { org_id: orgId, assigned_user_id: assignedUserId });
  for (const r of await ctx.store.table('repairs').findMany({ device_id: deviceId, status: { in: [...REPAIR_OPEN_STATUSES] } })) {
    if (r.org_id !== orgId) await ctx.store.table('repairs').update(r.id, { org_id: orgId });
  }
  if (!orgId) {
    for (const a of await ctx.store.table('approval_requests').findMany({ status: 'pending', repair_id: { in: (await ctx.store.table('repairs').findMany({ device_id: deviceId })).map((r) => r.id) } })) {
      await ctx.store.table('approval_requests').update(a.id, { status: 'cancelled', decided_at: nowIso(ctx) });
    }
  }
}

/* ---------------- inviti ---------------- */

export async function createInvite(ctx: Ctx, actor: Actor, orgId: string, input: OrgInviteInput): Promise<OrgInviteDTO> {
  const { org, me } = await requireAdmin(ctx, actor, orgId);
  // Solo il titolare nomina altri amministratori.
  if (input.role === 'admin' && me.role !== 'owner') throw BadRequest('Solo il titolare può invitare un amministratore');
  if (org.kind === 'family' && input.role === 'employee') throw BadRequest('In una famiglia invita un familiare o un amministratore');
  if (org.kind === 'business' && input.role === 'member') throw BadRequest('In un’azienda invita un dipendente o un amministratore');
  const open = (await ctx.store.table('org_invites').findMany({ org_id: org.id, accepted_at: null, revoked_at: null })).filter((i) => new Date(i.expires_at) > ctx.clock.now());
  if (open.length >= MAX_OPEN_INVITES) throw RateLimited('Ci sono già molti inviti in attesa: annullane qualcuno.');
  const members = await ctx.store.table('memberships').count({ org_id: org.id, status: 'active' });
  if (members + open.length >= MAX_MEMBERS[org.kind]) throw Conflict('Il gruppo ha raggiunto il numero massimo di persone.');

  const raw = pickupCode(8);
  const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
  const now = ctx.clock.now();
  const row = await ctx.store.table('org_invites').insert({
    id: uuid(),
    org_id: org.id,
    invited_by_user_id: actor.userId,
    label: input.label,
    role: input.role,
    can_approve_quotes: input.role === 'admin' ? true : (input.canApproveQuotes ?? false),
    spending_limit_cents: input.role === 'admin' ? null : (input.spendingLimitCents ?? null),
    code_hash: codeHash(ctx, code),
    expires_at: new Date(now.getTime() + INVITE_TTL).toISOString(),
    accepted_by_user_id: null,
    accepted_at: null,
    revoked_at: null,
    created_at: now.toISOString(),
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'org.invite_created', entity: 'organization', entityId: org.id, meta: { role: row.role } });
  return { id: row.id, label: row.label, role: row.role, roleLabel: MEMBERSHIP_ROLE_LABELS[row.role], expiresAt: row.expires_at, code, link: toDeepLink(routes.invite(code)) };
}

export async function revokeInvite(ctx: Ctx, actor: Actor, orgId: string, inviteId: string): Promise<void> {
  await requireAdmin(ctx, actor, orgId);
  const inv = await ctx.store.table('org_invites').get(inviteId);
  if (!inv || inv.org_id !== orgId) throw NotFound('Invito non trovato');
  if (!inv.accepted_at && !inv.revoked_at) await ctx.store.table('org_invites').update(inv.id, { revoked_at: nowIso(ctx) });
}

export async function acceptInvite(ctx: Ctx, actor: Actor, code: string): Promise<OrgDetailDTO> {
  const inv = await ctx.store.table('org_invites').findOne({ code_hash: codeHash(ctx, code) });
  if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at) <= ctx.clock.now()) {
    throw NotFound('Codice non valido o scaduto: chiedi un nuovo invito.');
  }
  const org = await ctx.store.table('organizations').get(inv.org_id);
  if (!org) throw NotFound('Codice non valido o scaduto: chiedi un nuovo invito.');
  const t = ctx.store.table('memberships');
  const existing = await t.findOne({ org_id: org.id, user_id: actor.userId });
  if (existing?.status === 'active') throw Conflict('Fai già parte di questo gruppo.');
  const now = nowIso(ctx);
  const fields = { role: inv.role, status: 'active' as const, can_approve_quotes: inv.can_approve_quotes, spending_limit_cents: inv.spending_limit_cents, created_at: now };
  if (existing) await t.update(existing.id, fields);
  else await t.insert({ id: uuid(), org_id: org.id, user_id: actor.userId, ...fields });
  await ctx.store.table('org_invites').update(inv.id, { accepted_at: now, accepted_by_user_id: actor.userId });
  await notify(ctx, { userId: inv.invited_by_user_id, type: 'org.member_joined', path: routes.org(org.id) });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'org.joined', entity: 'organization', entityId: org.id, meta: { role: inv.role } });
  return getOrg(ctx, actor, org.id);
}

/* ---------------- membri ---------------- */

async function requireMembership(ctx: Ctx, orgId: string, memberId: string): Promise<MembershipRow> {
  const m = await ctx.store.table('memberships').get(memberId);
  if (!m || m.org_id !== orgId || m.status !== 'active') throw NotFound('Persona non trovata nel gruppo');
  return m;
}

export async function updateMember(ctx: Ctx, actor: Actor, orgId: string, memberId: string, input: MemberUpdateInput): Promise<OrgDetailDTO> {
  const { org, me } = await requireAdmin(ctx, actor, orgId);
  const m = await requireMembership(ctx, orgId, memberId);
  if (m.role === 'owner') throw BadRequest('I permessi del titolare non si modificano');
  if (me.role !== 'owner' && (m.role === 'admin' || input.role === 'admin')) throw BadRequest('Solo il titolare gestisce gli amministratori');
  if (input.role === 'employee' && org.kind === 'family') throw BadRequest('In una famiglia non ci sono dipendenti');
  if (input.role === 'member' && org.kind === 'business') throw BadRequest('In un’azienda usa il ruolo dipendente');
  const patch: Partial<MembershipRow> = {};
  if (input.role !== undefined) patch.role = input.role;
  if (input.canApproveQuotes !== undefined) patch.can_approve_quotes = input.canApproveQuotes;
  if (input.spendingLimitCents !== undefined) patch.spending_limit_cents = input.spendingLimitCents;
  await ctx.store.table('memberships').update(m.id, patch);
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'org.member_updated', entity: 'membership', entityId: m.id, meta: { ...patch } });
  return getOrg(ctx, actor, orgId);
}

/** Toglie una persona (o se stessi): perde subito l'accesso e i dispositivi assegnati tornano al gruppo. */
export async function removeMember(ctx: Ctx, actor: Actor, orgId: string, memberId: string): Promise<void> {
  const { me } = await requireMember(ctx, actor, orgId);
  const m = await requireMembership(ctx, orgId, memberId);
  const self = m.user_id === actor.userId;
  if (m.role === 'owner') throw BadRequest(self ? 'Il titolare non può uscire dal gruppo: prima chiudilo' : 'Il titolare non si può rimuovere');
  if (!self) {
    if (!isAdminRole(me.role)) throw NotFound('Persona non trovata nel gruppo');
    if (m.role === 'admin' && me.role !== 'owner') throw BadRequest('Solo il titolare rimuove un amministratore');
  }
  await detachMember(ctx, orgId, m);
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: self ? 'org.left' : 'org.member_removed', entity: 'membership', entityId: m.id });
}

async function detachMember(ctx: Ctx, orgId: string, m: MembershipRow): Promise<void> {
  await ctx.store.table('memberships').update(m.id, { status: 'removed' });
  for (const d of await ctx.store.table('devices').findMany({ org_id: orgId, assigned_user_id: m.user_id })) {
    // Un dispositivo personale messo nel gruppo esce con il suo proprietario.
    if (d.owner_user_id === m.user_id) await setDeviceOrg(ctx, d.id, null, null);
    else await ctx.store.table('devices').update(d.id, { assigned_user_id: null });
  }
  for (const d of await ctx.store.table('devices').findMany({ org_id: orgId, owner_user_id: m.user_id })) await setDeviceOrg(ctx, d.id, null, null);
  for (const a of await ctx.store.table('approval_requests').findMany({ org_id: orgId, requested_by_user_id: m.user_id, status: 'pending' })) {
    await ctx.store.table('approval_requests').update(a.id, { status: 'cancelled', decided_at: nowIso(ctx) });
  }
}

/** Il titolare chiude il gruppo: tutti escono, i dispositivi tornano ai proprietari. */
export async function closeOrg(ctx: Ctx, actor: Actor, orgId: string): Promise<void> {
  const { org, me } = await requireMember(ctx, actor, orgId);
  if (me.role !== 'owner') throw NotFound('Gruppo non trovato');
  await dissolve(ctx, org.id);
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'org.closed', entity: 'organization', entityId: org.id });
}

async function dissolve(ctx: Ctx, orgId: string): Promise<void> {
  for (const m of await ctx.store.table('memberships').findMany({ org_id: orgId, status: 'active' })) await detachMember(ctx, orgId, m);
  for (const d of await ctx.store.table('devices').findMany({ org_id: orgId })) await setDeviceOrg(ctx, d.id, null, null);
  for (const i of await ctx.store.table('org_invites').findMany({ org_id: orgId, accepted_at: null, revoked_at: null })) {
    await ctx.store.table('org_invites').update(i.id, { revoked_at: nowIso(ctx) });
  }
}

/** Cancellazione dell'account: esce da tutti i gruppi e chiude quelli di cui è titolare. */
export async function leaveAllOrgs(ctx: Ctx, userId: string): Promise<void> {
  for (const m of await ctx.store.table('memberships').findMany({ user_id: userId, status: 'active' })) {
    if (m.role === 'owner') await dissolve(ctx, m.org_id);
    else await detachMember(ctx, m.org_id, m);
  }
}

/* ---------------- dispositivi del gruppo ---------------- */

export async function addDevice(ctx: Ctx, actor: Actor, orgId: string, deviceId: string, assignedMemberId?: string | null): Promise<OrgDetailDTO> {
  await requireAdmin(ctx, actor, orgId);
  const d = await ctx.store.table('devices').get(deviceId);
  // Si possono mettere nel gruppo solo i propri dispositivi.
  if (!d || d.archived_at || d.owner_user_id !== actor.userId) throw NotFound('Dispositivo non trovato');
  if (d.org_id && d.org_id !== orgId) throw Conflict('Il dispositivo è già in un altro gruppo');
  const assigned = assignedMemberId ? await requireMembership(ctx, orgId, assignedMemberId) : null;
  await setDeviceOrg(ctx, d.id, orgId, assigned?.user_id ?? null);
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'org.device_added', entity: 'device', entityId: d.id });
  return getOrg(ctx, actor, orgId);
}

export async function assignDevice(ctx: Ctx, actor: Actor, orgId: string, deviceId: string, assignedMemberId: string | null): Promise<OrgDetailDTO> {
  await requireAdmin(ctx, actor, orgId);
  const d = await ctx.store.table('devices').get(deviceId);
  if (!d || d.org_id !== orgId || d.archived_at) throw NotFound('Dispositivo non trovato');
  const assigned = assignedMemberId ? await requireMembership(ctx, orgId, assignedMemberId) : null;
  await ctx.store.table('devices').update(d.id, { assigned_user_id: assigned?.user_id ?? null });
  return getOrg(ctx, actor, orgId);
}

/** Toglie un dispositivo dal gruppo: lo può fare il suo proprietario o il titolare. */
export async function removeDevice(ctx: Ctx, actor: Actor, orgId: string, deviceId: string): Promise<OrgDetailDTO> {
  const { me } = await requireMember(ctx, actor, orgId);
  const d = await ctx.store.table('devices').get(deviceId);
  if (!d || d.org_id !== orgId) throw NotFound('Dispositivo non trovato');
  if (d.owner_user_id !== actor.userId && me.role !== 'owner') throw NotFound('Dispositivo non trovato');
  await setDeviceOrg(ctx, d.id, null, null);
  return getOrg(ctx, actor, orgId);
}

/* ---------------- approvazioni ---------------- */

export async function decideApproval(ctx: Ctx, actor: Actor, approvalId: string, input: ApprovalDecisionInput): Promise<OrgDetailDTO> {
  const a = await ctx.store.table('approval_requests').get(approvalId);
  if (!a) throw NotFound('Richiesta non trovata');
  await requireAdmin(ctx, actor, a.org_id);
  if (a.status !== 'pending') throw Conflict('Questa richiesta è già stata gestita.');
  const repair = await ctx.store.table('repairs').get(a.repair_id);
  const quote = repair ? await currentQuote(ctx, repair.id) : null;
  const now = nowIso(ctx);
  if (!repair || !quote || quote.id !== a.quote_id || quote.status !== 'pending' || new Date(quote.valid_until) < ctx.clock.now()) {
    await ctx.store.table('approval_requests').update(a.id, { status: 'cancelled', decided_at: now });
    throw Conflict('Il preventivo è cambiato o è scaduto: la richiesta è stata annullata.');
  }
  const approved = input.decision === 'approve';
  await ctx.store.table('approval_requests').update(a.id, { status: approved ? 'approved' : 'rejected', decided_by_user_id: actor.userId, decided_at: now, note: input.note ?? null });
  if (approved) await applyQuoteDecision(ctx, actor.userId, repair, quote, 'approve');
  const device = await ctx.store.table('devices').get(repair.device_id);
  await notify(ctx, {
    userId: a.requested_by_user_id,
    type: 'approval.decided',
    params: { model: device?.model ?? 'dispositivo', approved: approved ? 'yes' : 'no' },
    path: routes.repairQuote(repair.id),
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: approved ? 'approval.approved' : 'approval.rejected', entity: 'approval', entityId: a.id });
  return getOrg(ctx, actor, a.org_id);
}
