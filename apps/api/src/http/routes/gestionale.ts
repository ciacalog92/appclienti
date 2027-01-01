import { Hono, type MiddlewareHandler } from 'hono';
import {
  GestionaleBatteryReadingSchema,
  GestionaleDocumentSchema,
  GestionaleInStorePaymentSchema,
  GestionalePickupVerifySchema,
  GestionalePriceListSchema,
  GestionaleQuoteSchema,
  GestionaleRepairEventSchema,
  GestionaleRepairUpsertSchema,
  GestionaleTicketMessageSchema,
} from '@bottega/shared';
import { audit } from '../../domain/audit';
import { nowIso, type Ctx } from '../../domain/context';
import { storeDocument } from '../../domain/documents';
import { recordInStorePayment } from '../../domain/payments';
import { publishQuote } from '../../domain/quotes';
import { applyRepairEvent, upsertRepairFromGestionale, verifyPickup } from '../../domain/repairs';
import { postStaffMessage } from '../../domain/support';
import { syncLinkedRepairs } from '../../domain/gestionale-link';
import { canAccessDevice } from '../../domain/policy';
import { safeEqual, uuid } from '../../lib/crypto';
import { BadRequest, Unauthorized } from '../../lib/errors';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from '../../lib/signature';
import { UniqueViolation } from '../../infra/store/types';
import { body, type AppEnv } from '../helpers';

/**
 * API in ingresso dal gestionale del negozio. Ogni richiesta è firmata
 * HMAC-SHA256 con timestamp; `Idempotency-Key` rende sicuri i nuovi tentativi.
 */

function verifyHmac(ctx: Ctx): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const raw = await c.req.text();
    const url = new URL(c.req.url);
    const ok = verifySignature({
      secret: ctx.config.gestionaleHmacSecret,
      timestamp: c.req.header(TIMESTAMP_HEADER),
      signature: c.req.header(SIGNATURE_HEADER),
      method: c.req.method,
      path: url.pathname + url.search,
      body: raw,
      now: ctx.clock.now(),
    });
    if (!ok) {
      await audit(ctx, { actorKind: 'gestionale', action: 'integration.signature_rejected', meta: { path: url.pathname } });
      throw Unauthorized('Firma non valida');
    }
    c.set('rawBody', raw);
    await next();
  };
}

function idempotency(ctx: Ctx): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const key = c.req.header('idempotency-key');
    if (!key || c.req.method === 'GET') return next();
    if (key.length > 120) throw BadRequest('Idempotency-Key troppo lunga');
    const scope = `gestionale:${c.req.method}:${new URL(c.req.url).pathname}`;
    const t = ctx.store.table('idempotency_keys');
    const stored = await t.findOne({ scope, key });
    if (stored) return c.json(stored.response.body as object, stored.response.status as 200);
    await next();
    if (c.res.status < 500 && c.res.headers.get('content-type')?.includes('application/json')) {
      const json = await c.res.clone().json();
      try {
        await t.insert({ id: uuid(), scope, key, response: { status: c.res.status, body: json }, created_at: nowIso(ctx) });
      } catch (err) {
        if (!(err instanceof UniqueViolation)) throw err;
      }
    }
  };
}

export function gestionaleRoutes(ctx: Ctx) {
  const r = new Hono<AppEnv>();
  r.use('/integrations/gestionale/*', verifyHmac(ctx), idempotency(ctx));

  /*
   * Avviso dal database del gestionale (trigger con pg_net): una scheda ha
   * cambiato stato. Porta solo l'id; l'API rilegge la scheda con la sua chiave,
   * quindi un avviso falso non può cambiare nulla.
   */
  r.post('/integrations/gestionale-db/schede', async (c) => {
    const token = ctx.config.GESTIONALE_WEBHOOK_TOKEN;
    const auth = c.req.header('authorization') ?? '';
    if (!token || !safeEqual(auth, `Bearer ${token}`)) throw Unauthorized('Token non valido');
    const input = (await c.req.json().catch(() => null)) as { id?: unknown } | null;
    const id = typeof input?.id === 'string' && /^[0-9a-f-]{36}$/i.test(input.id) ? input.id : null;
    if (!id) throw BadRequest('id mancante');
    const applied = await syncLinkedRepairs(ctx, { schedaIds: [id] });
    return c.json({ ok: true, linked: applied > 0 }, 202);
  });
  const base = '/integrations/gestionale';

  r.put(`${base}/repairs/:ref`, async (c) => {
    const input = await body(c, GestionaleRepairUpsertSchema);
    if (input.ref !== c.req.param('ref')) throw BadRequest('Riferimento non coerente');
    const repair = await upsertRepairFromGestionale(ctx, input);
    return c.json({ id: repair.id, status: repair.status, version: repair.version });
  });

  r.post(`${base}/repairs/:ref/events`, async (c) => {
    const result = await applyRepairEvent(ctx, c.req.param('ref'), await body(c, GestionaleRepairEventSchema));
    return c.json({ id: result.repair.id, status: result.repair.status, version: result.repair.version, duplicate: result.duplicate, statusChanged: result.statusChanged });
  });

  r.post(`${base}/repairs/:ref/quotes`, async (c) => {
    const q = await publishQuote(ctx, c.req.param('ref'), await body(c, GestionaleQuoteSchema));
    return c.json({ id: q.id, version: q.version, status: q.status, totalCents: q.total_cents }, 201);
  });

  r.post(`${base}/repairs/:ref/verify-pickup`, async (c) => c.json(await verifyPickup(ctx, c.req.param('ref'), (await body(c, GestionalePickupVerifySchema)).code)));

  r.post(`${base}/repairs/:ref/payments`, async (c) => {
    const p = await recordInStorePayment(ctx, c.req.param('ref'), await body(c, GestionaleInStorePaymentSchema));
    return c.json({ id: p.id, status: p.status }, 201);
  });

  r.put(`${base}/price-list`, async (c) => {
    const input = await body(c, GestionalePriceListSchema);
    const t = ctx.store.table('price_list_items');
    const seen = new Set<string>();
    const now = nowIso(ctx);
    for (const it of input.items) {
      seen.add(it.sku);
      const row = {
        sku: it.sku,
        device_category: it.deviceCategory,
        model_match: it.modelMatch,
        problem_category: it.problemCategory,
        repair_type: it.repairType,
        part_tier: it.partTier,
        price_cents: it.priceCents,
        duration_minutes: it.durationMinutes,
        warranty_months: it.warrantyMonths,
        is_downgrade: it.isDowngrade,
        active: it.active,
        list_version: input.listVersion,
        updated_at: now,
      };
      const existing = await t.findOne({ sku: it.sku });
      if (existing) await t.update(existing.id, row);
      else await t.insert({ id: uuid(), ...row });
    }
    let deactivated = 0;
    for (const old of await t.findMany({ active: true })) {
      if (!seen.has(old.sku)) {
        await t.update(old.id, { active: false, updated_at: now });
        deactivated++;
      }
    }
    await audit(ctx, { actorKind: 'gestionale', action: 'price_list.synced', meta: { version: input.listVersion, items: input.items.length, deactivated } });
    return c.json({ listVersion: input.listVersion, upserted: input.items.length, deactivated });
  });

  r.post(`${base}/documents`, async (c) => {
    const input = await body(c, GestionaleDocumentSchema);
    const existing = await ctx.store.table('documents').findOne({ gestionale_ref: input.ref });
    if (existing) return c.json({ id: existing.id, duplicate: true });
    const user = await ctx.store.table('users').get(input.customerId);
    if (!user || user.deleted_at) throw BadRequest('Cliente sconosciuto');
    const repair = input.repairRef ? await ctx.store.table('repairs').findOne({ gestionale_ref: input.repairRef }) : null;
    if (input.repairRef && (!repair || repair.customer_user_id !== user.id)) throw BadRequest('Riparazione non coerente con il cliente');
    if (input.deviceId) {
      const device = await ctx.store.table('devices').get(input.deviceId);
      if (!device || !(await canAccessDevice(ctx, user.id, device))) throw BadRequest('Il dispositivo non appartiene al cliente');
    }
    const bytes = new Uint8Array(Buffer.from(input.contentBase64, 'base64'));
    if (bytes.byteLength === 0 || bytes.byteLength > 10 * 1024 * 1024) throw BadRequest('File vuoto o oltre 10 MB');
    const doc = await storeDocument(ctx, {
      ownerUserId: user.id,
      kind: input.kind,
      title: input.title,
      bytes,
      mime: input.mime,
      deviceId: input.deviceId ?? repair?.device_id ?? null,
      repairId: repair?.id ?? null,
      issuedAt: input.issuedAt,
      gestionaleRef: input.ref,
    });
    return c.json({ id: doc.id, duplicate: false }, 201);
  });

  r.post(`${base}/tickets/:id/messages`, async (c) => {
    await postStaffMessage(ctx, c.req.param('id'), await body(c, GestionaleTicketMessageSchema));
    return c.json({ ok: true }, 201);
  });

  r.post(`${base}/battery-readings`, async (c) => {
    const input = await body(c, GestionaleBatteryReadingSchema);
    const device = await ctx.store.table('devices').get(input.deviceId);
    if (!device) throw BadRequest('Dispositivo sconosciuto');
    const row = await ctx.store.table('battery_readings').insert({
      id: uuid(),
      device_id: device.id,
      health_pct: input.healthPct,
      cycle_count: input.cycleCount ?? null,
      source: 'shop',
      measured_at: input.measuredAt,
    });
    return c.json({ id: row.id }, 201);
  });
  return r;
}
