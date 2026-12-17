import { Hono } from 'hono';
import { TicketCreateSchema, TicketMessageSchema, TicketRatingSchema } from '@bottega/shared';
import type { Ctx } from '../../domain/context';
import * as support from '../../domain/support';
import { NotEnabled } from '../../lib/errors';
import { actorOf, body, requireAuth, type AppEnv } from '../helpers';

export function supportRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  r.use('/tickets', requireAuth(ctx));
  r.use('/tickets/*', requireAuth(ctx));
  r.use('/tickets', async (c, next) => {
    if (c.req.method === 'POST' && ctx.gestionale.name === 'db') throw NotEnabled('La chat con il tecnico non è ancora attiva: chiamaci o scrivici su WhatsApp');
    await next();
  });
  r.get('/tickets', async (c) => c.json(await support.listTickets(ctx, actorOf(c))));
  r.post('/tickets', async (c) => c.json(await support.createTicket(ctx, actorOf(c), await body(c, TicketCreateSchema)), 201));
  r.get('/tickets/:id', async (c) => c.json(await support.getTicket(ctx, actorOf(c), c.req.param('id'))));
  r.post('/tickets/:id/messages', async (c) => c.json(await support.postCustomerMessage(ctx, actorOf(c), c.req.param('id'), (await body(c, TicketMessageSchema)).body), 201));
  r.post('/tickets/:id/rating', async (c) => {
    const input = await body(c, TicketRatingSchema);
    return c.json(await support.rateTicket(ctx, actorOf(c), c.req.param('id'), input.rating, input.comment));
  });
  return r;
}
