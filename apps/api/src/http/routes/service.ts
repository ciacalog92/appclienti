import { Hono } from 'hono';
import {
  BookingCreateSchema,
  BookingUpdateSchema,
  DelegateSchema,
  DeviceCreateSchema,
  DeviceUpdateSchema,
  EstimateQuerySchema,
  QuoteDecisionSchema,
  RepairLinkSchema,
  SlotsQuerySchema,
} from '@bottega/shared';
import * as bookings from '../../domain/bookings';
import type { Ctx } from '../../domain/context';
import * as devices from '../../domain/devices';
import { linkRepair, syncForUser } from '../../domain/gestionale-link';
import { decideQuote } from '../../domain/quotes';
import * as repairs from '../../domain/repairs';
import { actorOf, body, parse, rateLimit, requireAuth, type AppEnv } from '../helpers';

export function serviceRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  for (const p of ['/devices', '/devices/*', '/locations', '/slots', '/estimate', '/bookings', '/bookings/*', '/repairs', '/repairs/*']) {
    r.use(p, requireAuth(ctx));
  }

  r.get('/devices', async (c) => c.json(await devices.listDevices(ctx, actorOf(c))));
  r.post('/devices', async (c) => c.json(await devices.createDevice(ctx, actorOf(c), await body(c, DeviceCreateSchema)), 201));
  r.get('/devices/:id', async (c) => c.json(await devices.getPassport(ctx, actorOf(c), c.req.param('id'))));
  r.patch('/devices/:id', async (c) => c.json(await devices.updateDevice(ctx, actorOf(c), c.req.param('id'), await body(c, DeviceUpdateSchema))));
  r.delete('/devices/:id', async (c) => {
    await devices.archiveDevice(ctx, actorOf(c), c.req.param('id'));
    return c.body(null, 204);
  });

  r.get('/locations', async (c) => c.json(await bookings.listLocations(ctx)));
  r.get('/slots', async (c) => c.json(await bookings.getSlots(ctx, parse(SlotsQuerySchema, c.req.query()))));
  r.get('/estimate', async (c) => {
    const q = parse(EstimateQuerySchema, c.req.query());
    return c.json(await bookings.getEstimate(ctx, actorOf(c), q.deviceId, q.problemCategory));
  });

  r.get('/bookings', async (c) => c.json(await bookings.listBookings(ctx, actorOf(c))));
  r.post('/bookings', async (c) => c.json(await bookings.createBooking(ctx, actorOf(c), await body(c, BookingCreateSchema)), 201));
  r.get('/bookings/:id', async (c) => c.json(await bookings.getBooking(ctx, actorOf(c), c.req.param('id'))));
  r.patch('/bookings/:id', async (c) => c.json(await bookings.rescheduleBooking(ctx, actorOf(c), c.req.param('id'), (await body(c, BookingUpdateSchema)).slotId)));
  r.post('/bookings/:id/cancel', async (c) => c.json(await bookings.cancelBooking(ctx, actorOf(c), c.req.param('id'))));
  r.post('/bookings/:id/calendar-link', async (c) => c.json(await bookings.calendarLink(ctx, actorOf(c), c.req.param('id'))));

  r.get('/repairs', async (c) => {
    await syncForUser(ctx, actorOf(c).userId);
    return c.json(await repairs.listRepairs(ctx, actorOf(c)));
  });
  const linkLimit = rateLimit({ name: 'repair-link', max: 20, windowMs: 60 * 60_000, trustProxy: ctx.config.TRUST_PROXY, now: () => ctx.clock.now().getTime() });
  r.post('/repairs/link', linkLimit, async (c) => c.json(await linkRepair(ctx, actorOf(c), (await body(c, RepairLinkSchema)).code)));
  r.get('/repairs/:id', async (c) => {
    await syncForUser(ctx, actorOf(c).userId);
    return c.json(await repairs.getRepair(ctx, actorOf(c), c.req.param('id')));
  });
  r.post('/repairs/:id/quote/decision', async (c) => c.json(await decideQuote(ctx, actorOf(c), c.req.param('id'), await body(c, QuoteDecisionSchema))));
  r.put('/repairs/:id/delegate', async (c) => c.json(await repairs.setDelegate(ctx, actorOf(c), c.req.param('id'), (await body(c, DelegateSchema)).name)));
  r.delete('/repairs/:id/delegate', async (c) => c.json(await repairs.setDelegate(ctx, actorOf(c), c.req.param('id'), null)));
  return r;
}
