import { REPAIR_TERMINAL_STATUSES, type HomeDTO } from '@bottega/shared';
import { addMonths } from '../lib/time';
import { activeUser } from './auth';
import { type Actor, type Ctx } from './context';
import { toBookingDTO } from './bookings';
import { toDeviceDTO } from './devices';
import { unreadCount } from './notifications';
import { listSubscriptions } from './plans';
import { accessibleDevices, accessibleRepairs } from './policy';
import { toRepairSummary } from './repairs';

/** Riepilogo per la Home: una sola chiamata, tutto calcolato sul server. */
export async function getHome(ctx: Ctx, actor: Actor): Promise<HomeDTO> {
  const user = await activeUser(ctx, actor.userId);
  const now = ctx.clock.now();
  const devices = await accessibleDevices(ctx, actor.userId);
  const primary = devices.find((d) => d.is_primary) ?? devices[0] ?? null;
  const primaryDTO = primary ? await toDeviceDTO(ctx, primary) : null;

  const open = (await accessibleRepairs(ctx, actor.userId)).filter((r) => !REPAIR_TERMINAL_STATUSES.includes(r.status));
  const summaries = await Promise.all(open.map((r) => toRepairSummary(ctx, r)));
  const activeRepair = summaries.find((s) => s.needsAction) ?? summaries[0] ?? null;

  const [next] = (
    await ctx.store.table('bookings').findMany({ customer_user_id: actor.userId, status: { in: ['requested', 'confirmed'] }, starts_at: { gt: now.toISOString() } }, { orderBy: 'starts_at', limit: 1 })
  );
  const subs = await listSubscriptions(ctx, actor);
  const subscription = subs.find((s) => s.status === 'active' || s.status === 'past_due' || s.status === 'suspended') ?? null;

  let nextCheck: HomeDTO['nextCheck'] = null;
  const check = subscription?.benefitsUsage.find((b) => b.code === 'health_check' && b.limit != null && b.used < b.limit);
  if (check?.expiresAt) {
    nextCheck = { label: 'Controllo salute incluso nel piano', dueDate: check.expiresAt };
  } else if (primaryDTO?.battery) {
    const due = addMonths(new Date(primaryDTO.battery.measuredAt), 12);
    nextCheck = { label: 'Controllo batteria consigliato', dueDate: due.toISOString() };
  }

  return {
    firstName: user.full_name.split(' ')[0] ?? user.full_name,
    primaryDevice: primaryDTO,
    activeRepair,
    nextBooking: next ? await toBookingDTO(ctx, next) : null,
    subscription,
    unreadNotifications: await unreadCount(ctx, actor.userId),
    nextCheck,
    deviceCount: devices.length,
  };
}
