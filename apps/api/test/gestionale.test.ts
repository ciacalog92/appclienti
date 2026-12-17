import { parseDeepLink } from '@bottega/shared';
import { describe, expect, it } from 'vitest';
import { MINUTE } from '../src/lib/time';
import { lastPushTo, registerPush, setup } from './helpers';

const base = '/v1/integrations/gestionale';
const REF = 'SEED-BT-2026-0142';

describe('firma e idempotenza', () => {
  it('rifiuta richieste senza firma, con firma sbagliata o troppo vecchie', async () => {
    const env = await setup();
    const ev = { eventId: 'e-1', status: 'in_repair', occurredAt: env.clock.now().toISOString() };
    const unsigned = await env.call('POST', `${base}/repairs/${REF}/events`, { body: ev });
    expect(unsigned.status).toBe(401);
    const wrong = await env.gest('POST', `${base}/repairs/${REF}/events`, ev, { secret: 'x'.repeat(40) });
    expect(wrong.status).toBe(401);
    const old = await env.gest('POST', `${base}/repairs/${REF}/events`, ev, { timestamp: String(env.clock.now().getTime() - 10 * MINUTE) });
    expect(old.status).toBe(401);
    const ok = await env.gest('POST', `${base}/repairs/${REF}/events`, ev);
    expect(ok.status).toBe(200);
    const audit = await env.store.table('audit_log').findMany({ action: 'integration.signature_rejected' });
    expect(audit.length).toBe(3);
  });

  it('il corpo non può essere alterato dopo la firma', async () => {
    const env = await setup();
    const { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } = await import('../src/lib/signature');
    const ts = String(env.clock.now().getTime());
    const signed = JSON.stringify({ eventId: 'e-2', status: 'testing', occurredAt: env.clock.now().toISOString() });
    const tampered = signed.replace('testing', 'delivered');
    const res = await env.app.request(`${base}/repairs/${REF}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [TIMESTAMP_HEADER]: ts, [SIGNATURE_HEADER]: sign('test-gestionale-hmac-secret-0123456789abcdef', ts, 'POST', `${base}/repairs/${REF}/events`, signed) },
      body: tampered,
    });
    expect(res.status).toBe(401);
  });

  it('Idempotency-Key: lo stesso invio ripetuto restituisce la stessa risposta', async () => {
    const env = await setup();
    const doc = {
      ref: 'DOC-1',
      customerId: env.ids.giulia,
      kind: 'invoice',
      title: 'Fattura 12/2026',
      issuedAt: env.clock.now().toISOString(),
      mime: 'application/pdf',
      contentBase64: Buffer.from('%PDF-1.4 demo').toString('base64'),
    };
    const a = await env.gest('POST', `${base}/documents`, doc, { idempotencyKey: 'k-1' });
    const b = await env.gest('POST', `${base}/documents`, doc, { idempotencyKey: 'k-1' });
    expect(a.status).toBe(201);
    expect(b.body).toEqual(a.body);
    const c = await env.gest('POST', `${base}/documents`, doc, { idempotencyKey: 'k-2' });
    expect(c.body).toEqual({ id: a.body.id, duplicate: true });
    expect((await env.store.table('documents').findMany({ gestionale_ref: 'DOC-1' })).length).toBe(1);
  });
});

describe('stati della riparazione', () => {
  it('il negozio cambia stato: il cliente vede la timeline e riceve la push giusta', async () => {
    const env = await setup();
    const token = await env.giulia();
    const push = await registerPush(env, token);
    const at = env.clock.now().toISOString();
    const res = await env.gest('POST', `${base}/repairs/${REF}/events`, {
      eventId: 'evt-100',
      status: 'in_repair',
      occurredAt: at,
      publicNote: 'Smontaggio completato, display in sostituzione.',
      technicianName: 'Luca',
      photos: [{ url: 'https://files.example/foto1.jpg', stage: 'before' }],
    });
    expect(res.body).toMatchObject({ status: 'in_repair', duplicate: false, statusChanged: true });

    const p = lastPushTo(env, push)!;
    expect(p.body).toContain('iPhone 13 Pro');
    expect(parseDeepLink(p.data.deepLink)).toBe(`/riparazioni/${env.ids.repairQuote}`);

    const repair = await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token });
    expect(repair.body.status).toBe('in_repair');
    expect(repair.body.technicianName).toBe('Luca');
    const last = repair.body.events.at(-1);
    expect(last.note).toContain('Smontaggio');
    expect(last.photos.length).toBe(1);
  });

  it('eventi duplicati, fuori ordine e su stati conclusi non fanno danni', async () => {
    const env = await setup();
    const t0 = env.clock.now().getTime();
    const at = (min: number) => new Date(t0 + min * MINUTE).toISOString();
    const send = (eventId: string, status: string, min: number) =>
      env.gest('POST', `${base}/repairs/${REF}/events`, { eventId, status, occurredAt: at(min) });

    expect((await send('a', 'testing', 10)).body.statusChanged).toBe(true);
    // duplicato
    const dup = await send('a', 'testing', 10);
    expect(dup.body.duplicate).toBe(true);
    // evento più vecchio arrivato dopo: registrato in timeline ma lo stato non torna indietro
    const late = await send('b', 'in_repair', 5);
    expect(late.body).toMatchObject({ status: 'testing', statusChanged: false });
    // consegnato: stato finale
    expect((await send('c', 'delivered', 20)).body.status).toBe('delivered');
    const reopen = await send('d', 'in_repair', 30);
    expect(reopen.body).toMatchObject({ status: 'delivered', statusChanged: false });
  });

  it('«pronto»: codice di ritiro solo in app e verificabile al banco; poi consegna e garanzia', async () => {
    const env = await setup();
    const token = await env.giulia();
    await env.gest('POST', `${base}/repairs/${REF}/events`, { eventId: 'r1', status: 'ready', occurredAt: env.clock.now().toISOString() });
    const repair = await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token });
    const code = repair.body.pickup.code as string;
    expect(code).toMatch(/^[A-Z2-9]{6,}$/);
    expect(repair.body.pickup.qrPayload).toContain(code);

    // Marco non vede il codice (non vede proprio la riparazione)
    const marco = await env.marco();
    expect((await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token: marco })).status).toBe(404);

    expect((await env.gest('POST', `${base}/repairs/${REF}/verify-pickup`, { code: 'ZZZZZZZZ' })).body.valid).toBe(false);
    const ok = await env.gest('POST', `${base}/repairs/${REF}/verify-pickup`, { code: code.toLowerCase() });
    expect(ok.body).toMatchObject({ valid: true, customerName: 'Giulia Rossi' });

    // delega al ritiro
    await env.call('PUT', `/v1/repairs/${env.ids.repairQuote}/delegate`, { token, body: { name: 'Mario Rossi' } });
    expect((await env.gest('POST', `${base}/repairs/${REF}/verify-pickup`, { code })).body.delegateName).toBe('Mario Rossi');

    env.clock.advance(MINUTE);
    await env.gest('POST', `${base}/repairs/${REF}/events`, { eventId: 'r2', status: 'delivered', occurredAt: env.clock.now().toISOString() });
    const after = await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token });
    expect(after.body.pickup.code).toBeNull();
    expect(after.body.documents.some((d: { kind: string }) => d.kind === 'warranty')).toBe(true);
    // il vecchio codice non vale più
    expect((await env.gest('POST', `${base}/repairs/${REF}/verify-pickup`, { code })).body.valid).toBe(false);
  });

  it('nuova scheda di riparazione dal gestionale per un dispositivo del cliente', async () => {
    const env = await setup();
    const res = await env.gest('PUT', `${base}/repairs/GEST-777`, {
      ref: 'GEST-777',
      code: 'BT-2026-0200',
      customerId: env.ids.giulia,
      deviceId: env.ids.mac,
      status: 'received',
      problemSummary: 'Ventola rumorosa',
      intakeAt: env.clock.now().toISOString(),
    });
    expect(res.status).toBe(200);
    // dispositivo di un altro cliente: rifiutato
    const marcoDevice = (await env.store.table('devices').findMany({ owner_user_id: env.ids.marco! }))[0]!;
    const bad = await env.gest('PUT', `${base}/repairs/GEST-778`, {
      ref: 'GEST-778',
      code: 'BT-2026-0201',
      customerId: env.ids.giulia,
      deviceId: marcoDevice.id,
      status: 'received',
      problemSummary: 'x',
      intakeAt: env.clock.now().toISOString(),
    });
    expect(bad.status).toBe(400);
  });
});

describe('listino, documenti, pagamenti al banco, batteria', () => {
  it('sincronizza il listino: aggiorna, aggiunge e disattiva ciò che manca', async () => {
    const env = await setup();
    const res = await env.gest('PUT', `${base}/price-list`, {
      listVersion: '2027-01',
      items: [
        { sku: 'IP-BAT-PRE', deviceCategory: 'iphone', modelMatch: '*', problemCategory: 'battery', repairType: 'Sostituzione batteria', partTier: 'premium', priceCents: 7400, durationMinutes: 45, warrantyMonths: 12 },
        { sku: 'NEW-1', deviceCategory: 'ipad', modelMatch: '*', problemCategory: 'camera', repairType: 'Fotocamera', partTier: null, priceCents: 9900, durationMinutes: 60, warrantyMonths: 6 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.upserted).toBe(2);
    expect(res.body.deactivated).toBeGreaterThan(20);
    const token = await env.giulia();
    const est = await env.call('GET', `/v1/estimate?deviceId=${env.ids.iphone}&problemCategory=battery`, { token });
    expect(est.body.options.map((o: { priceCents: number }) => o.priceCents)).toEqual([7400]);
    const none = await env.call('GET', `/v1/estimate?deviceId=${env.ids.iphone}&problemCategory=screen`, { token });
    expect(none.body.available).toBe(false);
  });

  it('documento caricato dal gestionale: visibile al cliente, rifiutato se di un altro cliente', async () => {
    const env = await setup();
    const marcoDevice = (await env.store.table('devices').findMany({ owner_user_id: env.ids.marco! }))[0]!;
    const doc = (ref: string, deviceId?: string) => ({
      ref,
      customerId: env.ids.giulia,
      ...(deviceId ? { deviceId } : {}),
      kind: 'invoice',
      title: 'Fattura',
      issuedAt: env.clock.now().toISOString(),
      mime: 'application/pdf',
      contentBase64: Buffer.from('%PDF-1.4').toString('base64'),
    });
    expect((await env.gest('POST', `${base}/documents`, doc('D-1', env.ids.iphone))).status).toBe(201);
    expect((await env.gest('POST', `${base}/documents`, doc('D-2', marcoDevice.id))).status).toBe(400);
    const token = await env.giulia();
    const list = await env.call('GET', '/v1/documents', { token });
    expect(list.body.some((d: { title: string }) => d.title === 'Fattura')).toBe(true);
  });

  it('pagamento al banco registrato una sola volta', async () => {
    const env = await setup();
    const p = { paymentRef: 'POS-1', amountCents: 15400, paidAt: env.clock.now().toISOString(), method: 'card' };
    const a = await env.gest('POST', `${base}/repairs/${REF}/payments`, p);
    const b = await env.gest('POST', `${base}/repairs/${REF}/payments`, p);
    expect(a.body.id).toBe(b.body.id);
    expect((await env.store.table('payments').findMany({ reference_id: env.ids.repairQuote! })).length).toBe(1);
  });

  it('lettura batteria dal banco nel passaporto del dispositivo', async () => {
    const env = await setup();
    await env.gest('POST', `${base}/battery-readings`, { deviceId: env.ids.iphone, healthPct: 81, cycleCount: 640, measuredAt: env.clock.now().toISOString() });
    const token = await env.giulia();
    const passport = await env.call('GET', `/v1/devices/${env.ids.iphone}`, { token });
    expect(passport.body.battery).toMatchObject({ healthPct: 81, source: 'shop' });
    expect(passport.body.batteryHistory.length).toBeGreaterThan(1);
  });
});
