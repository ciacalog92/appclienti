import { Hono } from 'hono';
import { z } from 'zod';
import { DemoPaymentConfirmSchema, PaymentIntentSchema, SubscriptionCreateSchema } from '@bottega/shared';
import type { Ctx } from '../../domain/context';
import * as documents from '../../domain/documents';
import * as payments from '../../domain/payments';
import * as plans from '../../domain/plans';
import { actorOf, body, requireAuth, type AppEnv } from '../helpers';

export function commerceRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  for (const p of ['/subscriptions', '/subscriptions/*', '/payments', '/payments/*', '/documents', '/documents/*']) r.use(p, requireAuth(ctx));

  // Il catalogo dei piani è pubblico: prezzi e benefici arrivano dal backend.
  r.get('/plans', async (c) => c.json(await plans.listPlans(ctx)));

  r.get('/subscriptions', async (c) => c.json(await plans.listSubscriptions(ctx, actorOf(c))));
  r.post('/subscriptions', async (c) => c.json(await plans.subscribe(ctx, actorOf(c), await body(c, SubscriptionCreateSchema)), 201));
  r.post('/subscriptions/:id/cancel', async (c) => c.json(await plans.cancelSubscription(ctx, actorOf(c), c.req.param('id'))));
  r.post('/subscriptions/:id/replace-device', async (c) => {
    const input = await body(c, z.object({ fromDeviceId: z.string().min(1).max(64), toDeviceId: z.string().min(1).max(64) }));
    return c.json(await plans.replaceDevice(ctx, actorOf(c), c.req.param('id'), input.fromDeviceId, input.toDeviceId));
  });

  r.post('/payments/intents', async (c) => c.json(await payments.createPaymentIntent(ctx, actorOf(c), await body(c, PaymentIntentSchema)), 201));
  r.get('/payments/:id', async (c) => c.json(await payments.getPayment(ctx, actorOf(c), c.req.param('id'))));
  r.post('/payments/:id/demo-confirm', async (c) =>
    c.json(await payments.confirmDemoPayment(ctx, actorOf(c), c.req.param('id'), (await body(c, DemoPaymentConfirmSchema)).outcome)),
  );

  r.get('/documents', async (c) => c.json(await documents.listDocuments(ctx, actorOf(c))));
  r.post('/documents/:id/link', async (c) => c.json(await documents.createDocumentLink(ctx, actorOf(c), c.req.param('id'))));
  return r;
}
