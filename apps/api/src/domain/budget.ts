import { APPROVAL_STATUS_LABELS, routes, type QuoteApprovalDTO } from '@bottega/shared';
import type { ApprovalRow, MembershipRow, QuoteRow, RepairRow } from '../infra/store/schema';
import { uuid } from '../lib/crypto';
import { romeDate, romeLocalToUtc } from '../lib/time';
import { audit } from './audit';
import { nowIso, type Ctx } from './context';
import { notify } from './notifications';

/**
 * Budget e limiti di spesa di famiglie e aziende.
 * - Titolare e amministratori approvano sempre (al massimo vedono che il budget è superato).
 * - Gli altri membri approvano da soli solo se hanno il permesso, il preventivo
 *   rientra nel loro limite e nel budget mensile rimasto; altrimenti parte una
 *   richiesta al responsabile.
 */

export type ApprovalReason = ApprovalRow['reason'];

export const APPROVAL_REASON_LABELS: Record<ApprovalReason, string> = {
  role: 'Serve l’ok del responsabile per approvare i preventivi',
  member_limit: 'Supera il tuo limite di spesa',
  budget: 'Supera il budget mensile del gruppo',
};

export function isAdminRole(role: MembershipRow['role']): boolean {
  return role === 'owner' || role === 'admin';
}

/** Inizio del mese in corso, ora di Roma, in UTC. */
export function monthStart(ctx: Ctx): string {
  const today = romeDate(ctx.clock.now());
  return romeLocalToUtc(`${today.slice(0, 7)}-01`, 0, 0).toISOString();
}

/** Preventivi approvati nel mese per le riparazioni del gruppo. */
export async function spentThisMonth(ctx: Ctx, orgId: string): Promise<number> {
  const repairs = await ctx.store.table('repairs').findMany({ org_id: orgId });
  if (!repairs.length) return 0;
  const quotes = await ctx.store.table('quotes').findMany({ repair_id: { in: repairs.map((r) => r.id) }, status: 'approved', decided_at: { gte: monthStart(ctx) } });
  return quotes.reduce((sum, q) => sum + q.total_cents, 0);
}

/** null = può decidere da solo; altrimenti il motivo per cui serve il responsabile. */
export async function approvalNeeded(ctx: Ctx, userId: string, repair: RepairRow, quote: QuoteRow): Promise<ApprovalReason | null> {
  if (!repair.org_id) return null;
  const m = await ctx.store.table('memberships').findOne({ org_id: repair.org_id, user_id: userId, status: 'active' });
  // Chi non fa (più) parte del gruppo decide per sé, come un cliente privato.
  if (!m || isAdminRole(m.role)) return null;
  if (!m.can_approve_quotes) return 'role';
  if (m.spending_limit_cents !== null && quote.total_cents > m.spending_limit_cents) return 'member_limit';
  const org = await ctx.store.table('organizations').get(repair.org_id);
  if (org?.monthly_budget_cents != null && (await spentThisMonth(ctx, org.id)) + quote.total_cents > org.monthly_budget_cents) return 'budget';
  return null;
}

/** Crea (o riusa) la richiesta al responsabile e avvisa titolare e amministratori. */
export async function requestApproval(ctx: Ctx, userId: string, repair: RepairRow, quote: QuoteRow, reason: ApprovalReason): Promise<ApprovalRow> {
  const t = ctx.store.table('approval_requests');
  const existing = await t.findOne({ quote_id: quote.id, status: 'pending' });
  if (existing) return existing;
  const row = await t.insert({
    id: uuid(),
    org_id: repair.org_id!,
    repair_id: repair.id,
    quote_id: quote.id,
    quote_version: quote.version,
    requested_by_user_id: userId,
    amount_cents: quote.total_cents,
    reason,
    status: 'pending',
    decided_by_user_id: null,
    decided_at: null,
    note: null,
    created_at: nowIso(ctx),
  });
  const device = await ctx.store.table('devices').get(repair.device_id);
  const admins = await ctx.store.table('memberships').findMany({ org_id: repair.org_id!, status: 'active', role: { in: ['owner', 'admin'] } });
  for (const a of admins) {
    if (a.user_id === userId) continue;
    await notify(ctx, { userId: a.user_id, type: 'approval.requested', params: { model: device?.model ?? 'dispositivo' }, path: routes.org(repair.org_id!) });
  }
  await audit(ctx, { actorKind: 'user', actorId: userId, action: 'approval.requested', entity: 'approval', entityId: row.id, meta: { reason, amountCents: quote.total_cents } });
  return row;
}

export async function quoteApproval(ctx: Ctx, quote: QuoteRow): Promise<QuoteApprovalDTO | null> {
  const [a] = await ctx.store.table('approval_requests').findMany({ quote_id: quote.id }, { orderBy: 'created_at', desc: true, limit: 1 });
  if (!a) return null;
  return { id: a.id, status: a.status, statusLabel: APPROVAL_STATUS_LABELS[a.status], reasonLabel: APPROVAL_REASON_LABELS[a.reason], note: a.note };
}
