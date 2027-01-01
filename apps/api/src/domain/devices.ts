import {
  DEVICE_CATEGORY_LABELS,
  REPAIR_TERMINAL_STATUSES,
  type DeviceCreateInput,
  type DeviceDTO,
  type DevicePassportDTO,
  type DeviceUpdateInput,
  type WarrantyDTO,
} from '@bottega/shared';
import { uuid } from '../lib/crypto';
import { Conflict } from '../lib/errors';
import { last4, maskImeiLast4, maskSerialLast4 } from '../lib/mask';
import { DAY } from '../lib/time';
import type { DeviceRow } from '../infra/store/schema';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { toDocumentDTO } from './documents';
import { accessibleDevices, requireDevice } from './policy';
import { toRepairSummary } from './repairs';

function warranties(ctx: Ctx, d: DeviceRow): WarrantyDTO[] {
  const now = ctx.clock.now().getTime();
  const out: WarrantyDTO[] = [];
  const push = (kind: 'apple' | 'shop', label: string, until: string | null) => {
    if (!until) return;
    const end = new Date(`${until}T23:59:59Z`).getTime();
    out.push({ kind, label, until, active: end >= now, daysLeft: Math.max(0, Math.ceil((end - now) / DAY)) });
  };
  push('apple', d.purchase_date ? 'Garanzia limitata Apple (stimata dalla data di acquisto)' : 'Garanzia limitata Apple', d.apple_warranty_until);
  push('shop', 'Garanzia Bottega Tech sull’ultima riparazione', d.shop_warranty_until);
  return out;
}

export async function toDeviceDTO(ctx: Ctx, d: DeviceRow): Promise<DeviceDTO> {
  const [battery] = await ctx.store.table('battery_readings').findMany({ device_id: d.id }, { orderBy: 'measured_at', desc: true, limit: 1 });
  const links = await ctx.store.table('subscription_devices').findMany({ device_id: d.id, removed_at: null });
  let coveredBy: DeviceDTO['coveredBy'] = null;
  for (const link of links) {
    const sub = await ctx.store.table('subscriptions').get(link.subscription_id);
    if (sub && (sub.status === 'active' || sub.status === 'past_due')) {
      const plan = await ctx.store.table('plans').get(sub.plan_id);
      coveredBy = { subscriptionId: sub.id, planName: plan?.name ?? 'Piano' };
      break;
    }
  }
  const active = (await ctx.store.table('repairs').findMany({ device_id: d.id }, { orderBy: 'intake_at', desc: true })).find(
    (r) => !REPAIR_TERMINAL_STATUSES.includes(r.status),
  );
  return {
    id: d.id,
    category: d.category,
    categoryLabel: DEVICE_CATEGORY_LABELS[d.category],
    model: d.model,
    capacityGb: d.capacity_gb,
    color: d.color,
    nickname: d.nickname,
    serialMasked: maskSerialLast4(d.serial_last4),
    imeiMasked: maskImeiLast4(d.imei_last4),
    purchaseDate: d.purchase_date,
    isPrimary: d.is_primary,
    battery: battery
      ? { healthPct: battery.health_pct, cycleCount: battery.cycle_count, measuredAt: battery.measured_at, source: battery.source }
      : null,
    warranties: warranties(ctx, d),
    coveredBy,
    activeRepairId: active?.id ?? null,
  };
}

export async function listDevices(ctx: Ctx, actor: Actor): Promise<DeviceDTO[]> {
  const rows = await accessibleDevices(ctx, actor.userId);
  return Promise.all(rows.map((d) => toDeviceDTO(ctx, d)));
}

export async function getPassport(ctx: Ctx, actor: Actor, deviceId: string): Promise<DevicePassportDTO> {
  const d = await requireDevice(ctx, actor.userId, deviceId);
  const base = await toDeviceDTO(ctx, d);
  const history = await ctx.store.table('battery_readings').findMany({ device_id: d.id }, { orderBy: 'measured_at' });
  const repairs = await ctx.store.table('repairs').findMany({ device_id: d.id }, { orderBy: 'intake_at', desc: true });
  const docs = await ctx.store.table('documents').findMany({ device_id: d.id }, { orderBy: 'issued_at', desc: true });
  let totalSpentCents = 0;
  for (const r of repairs) {
    const paid = await ctx.store.table('payments').findMany({ reference_id: r.id, status: 'succeeded' });
    totalSpentCents += paid.reduce((s, p) => s + p.amount_cents, 0);
  }
  return {
    ...base,
    batteryHistory: history.map((b) => ({ healthPct: b.health_pct, cycleCount: b.cycle_count, measuredAt: b.measured_at, source: b.source })),
    repairs: await Promise.all(repairs.map((r) => toRepairSummary(ctx, r, d))),
    documents: docs.map(toDocumentDTO),
    totalSpentCents,
  };
}

function addYear(date: string): string {
  const [y, m, d] = date.split('-');
  return `${Number(y) + 1}-${m}-${d}`;
}

export async function createDevice(ctx: Ctx, actor: Actor, input: DeviceCreateInput): Promise<DeviceDTO> {
  const t = ctx.store.table('devices');
  const mine = await t.findMany({ owner_user_id: actor.userId, archived_at: null });
  if (mine.length >= 30) throw Conflict('Hai raggiunto il numero massimo di dispositivi');
  const isPrimary = input.isPrimary ?? mine.length === 0;
  if (isPrimary) for (const d of mine.filter((x) => x.is_primary)) await t.update(d.id, { is_primary: false });
  const row = await t.insert({
    id: uuid(),
    owner_user_id: actor.userId,
    org_id: null,
    assigned_user_id: null,
    category: input.category,
    model: input.model,
    capacity_gb: input.capacityGb ?? null,
    color: input.color ?? null,
    nickname: input.nickname ?? null,
    serial_enc: input.serial ? ctx.cipher.encrypt(input.serial) : null,
    serial_last4: input.serial ? last4(input.serial) : null,
    imei_enc: input.imei ? ctx.cipher.encrypt(input.imei) : null,
    imei_last4: input.imei ? last4(input.imei) : null,
    purchase_date: input.purchaseDate ?? null,
    apple_warranty_until: input.purchaseDate ? addYear(input.purchaseDate) : null,
    shop_warranty_until: null,
    is_primary: isPrimary,
    created_at: nowIso(ctx),
    archived_at: null,
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'device.created', entity: 'device', entityId: row.id });
  return toDeviceDTO(ctx, row);
}

export async function updateDevice(ctx: Ctx, actor: Actor, deviceId: string, input: DeviceUpdateInput): Promise<DeviceDTO> {
  const d = await requireDevice(ctx, actor.userId, deviceId, { manage: true });
  const t = ctx.store.table('devices');
  if (input.isPrimary) {
    for (const other of await t.findMany({ owner_user_id: d.owner_user_id, is_primary: true })) {
      if (other.id !== d.id) await t.update(other.id, { is_primary: false });
    }
  }
  const row = await t.update(d.id, {
    ...(input.nickname !== undefined ? { nickname: input.nickname } : {}),
    ...(input.color !== undefined ? { color: input.color } : {}),
    ...(input.isPrimary !== undefined ? { is_primary: input.isPrimary } : {}),
  });
  return toDeviceDTO(ctx, row);
}

export async function archiveDevice(ctx: Ctx, actor: Actor, deviceId: string): Promise<void> {
  const d = await requireDevice(ctx, actor.userId, deviceId, { manage: true });
  const open = (await ctx.store.table('repairs').findMany({ device_id: d.id })).some((r) => !REPAIR_TERMINAL_STATUSES.includes(r.status));
  if (open) throw Conflict('Il dispositivo ha una riparazione in corso');
  await ctx.store.table('devices').update(d.id, { archived_at: nowIso(ctx), is_primary: false });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'device.archived', entity: 'device', entityId: d.id });
}
