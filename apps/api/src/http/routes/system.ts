import { Hono } from 'hono';
import type { MetaDTO } from '@bottega/shared';
import { bookingIcs } from '../../domain/bookings';
import type { Ctx } from '../../domain/context';
import * as demo from '../../domain/demo';
import { DEMO_ACCOUNT } from '../../seed/demo';
import { readDocumentFile, verifySignedUrl } from '../../domain/documents';
import { runAllJobs } from '../../domain/jobs';
import { safeEqual } from '../../lib/crypto';
import { NotEnabled, NotFound, Unauthorized } from '../../lib/errors';
import { actorOf, requireAuth, type AppEnv } from '../helpers';

export const DISCLAIMER =
  'Bottega Tech è un negozio indipendente di riparazioni a Siena. Non è un centro di assistenza autorizzato Apple.';

export function features(ctx: Ctx): MetaDTO['features'] {
  const dbGestionale = ctx.gestionale.name === 'db';
  return {
    bookings: !dbGestionale,
    payments: ctx.payments.name !== 'off',
    supportChat: !dbGestionale,
    aiDiagnosis: ctx.config.AI_DRIVER !== 'off',
    linkRepairByCode: typeof ctx.gestionale.findSchede === 'function',
    smsVerification: !ctx.config.EMAIL_DRIVER,
  };
}

export function systemRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();

  r.get('/meta', (c) =>
    c.json({
      apiVersion: '1.0.0',
      demoMode: ctx.config.DEMO_MODE,
      paymentsMode: ctx.payments.name,
      features: features(ctx),
      shopName: 'Bottega Tech',
      disclaimer: DISCLAIMER,
      supportPhone: ctx.config.SUPPORT_PHONE,
      termsVersion: ctx.config.TERMS_VERSION,
      ...(ctx.config.DEMO_MODE ? { demoAccount: DEMO_ACCOUNT } : {}),
    } satisfies MetaDTO),
  );

  /* ---------- link firmati (aperti dal browser o dal sistema operativo) ---------- */
  r.get('/public/documents/:id', async (c) => {
    const id = c.req.param('id');
    if (!verifySignedUrl(ctx, 'doc', id, c.req.query('exp'), c.req.query('sig'))) throw NotFound('Link scaduto o non valido');
    const file = await readDocumentFile(ctx, id);
    c.header('content-type', file.mime);
    c.header('content-disposition', `inline; filename="${file.filename}"`);
    c.header('cache-control', 'private, no-store');
    return c.body(file.bytes as Uint8Array<ArrayBuffer>);
  });
  r.get('/public/bookings/:id/calendar.ics', async (c) => {
    const id = c.req.param('id');
    if (!verifySignedUrl(ctx, 'ics', id, c.req.query('exp'), c.req.query('sig'))) throw NotFound('Link scaduto o non valido');
    c.header('content-type', 'text/calendar; charset=utf-8');
    c.header('content-disposition', 'attachment; filename="bottega-tech.ics"');
    c.header('cache-control', 'private, no-store');
    return c.body(await bookingIcs(ctx, id));
  });

  /* ---------- job pianificati (cron esterno o Supabase cron) ---------- */
  r.post('/internal/jobs/run', async (c) => {
    const secret = c.req.header('x-internal-secret') ?? '';
    if (!safeEqual(secret, ctx.config.internalJobsSecret)) throw Unauthorized();
    return c.json(await runAllJobs(ctx));
  });

  /* ---------- webhook Stripe: attivo solo dopo l'approvazione ---------- */
  r.post('/webhooks/stripe', () => {
    throw NotEnabled('Pagamenti reali non ancora attivati');
  });

  /* ---------- strumenti DEMO (simulano il gestionale) ---------- */
  r.use('/demo/*', requireAuth(ctx));
  r.post('/demo/repairs/:id/advance', async (c) => c.json(await demo.advanceRepair(ctx, actorOf(c), c.req.param('id'))));
  r.post('/demo/bookings/:id/check-in', async (c) => c.json(await demo.checkInBooking(ctx, actorOf(c), c.req.param('id')), 201));
  r.post('/demo/tickets/:id/reply', async (c) => {
    await demo.staffReply(ctx, actorOf(c), c.req.param('id'));
    return c.body(null, 204);
  });
  r.post('/demo/jobs/run', async (c) => {
    if (!ctx.config.DEMO_MODE) throw NotEnabled('Strumenti demo disattivati');
    return c.json(await runAllJobs(ctx));
  });
  return r;
}
