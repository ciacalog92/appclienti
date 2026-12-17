import { parseDeepLink } from '@bottega/shared';
import { describe, expect, it } from 'vitest';
import { runAllJobs } from '../src/domain/jobs';
import { isSafePushText } from '../src/domain/notifications';
import { DAY, HOUR, MINUTE } from '../src/lib/time';
import { DEVICE, firstSlot, registerPush, setup } from './helpers';

/**
 * Criteri di accettazione del brief, in un unico percorso:
 *  1. registrarsi, aggiungere un iPhone, prenotare, ricevere conferma e promemoria push;
 *  2. il negozio cambia stato e il cliente vede timeline e push;
 *  3. approvare un preventivo, pagare, scaricare ricevuta e garanzia;
 *  4. nessun accesso a dati di altri clienti;
 *  5. push senza dati sensibili che aprono la schermata corretta;
 *  6. prezzi e sconti dal backend.
 * (I test automatici sono il criterio 7.)
 */
describe('percorso completo del cliente', () => {
  it('dalla registrazione al ritiro con garanzia', async () => {
    const env = await setup();
    const g = '/v1/integrations/gestionale';
    const email = 'laura@example.com';
    const password = 'Passw0rdSicura';
    const fresh = async () => (await env.login(email, password)).accessToken;

    // 1. registrazione, iPhone, prenotazione
    const reg = await env.call('POST', '/v1/auth/register', {
      body: { email, password, fullName: 'Laura Conti', device: DEVICE, acceptedTermsVersion: '2026-12' },
    });
    let token: string = reg.body.accessToken;
    const userId: string = reg.body.user.id;
    const pushToken = await registerPush(env, token);
    const device = await env.call('POST', '/v1/devices', {
      token,
      body: { category: 'iphone', model: 'iPhone 13', serial: 'F2LXK9Q8N0P1', imei: '356938035643809', purchaseDate: '2022-10-01' },
    });
    const est = await env.call('GET', `/v1/estimate?deviceId=${device.body.id}&problemCategory=screen`, { token });
    const slot = await firstSlot(env, token, env.ids.location!);
    const booking = await env.call('POST', '/v1/bookings', {
      token,
      body: { deviceId: device.body.id, problemCategory: 'screen', problemDescription: 'Vetro rotto', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id },
    });
    expect(booking.status).toBe(201);
    expect(booking.body.estimate).toEqual(est.body);
    env.clock.set(new Date(new Date(booking.body.startsAt).getTime() - 3 * HOUR));
    await runAllJobs(env.ctx);
    const titles = env.push.sent.filter((m) => m.to === pushToken).map((m) => m.title);
    expect(titles).toEqual(['Prenotazione confermata', 'Promemoria appuntamento']);

    // 2. il cliente arriva: il gestionale apre la scheda e aggiorna lo stato
    env.clock.set(booking.body.startsAt);
    const ref = 'GEST-5001';
    await env.gest('PUT', `${g}/repairs/${ref}`, {
      ref,
      code: 'BT-2026-0300',
      customerId: userId,
      deviceId: device.body.id,
      bookingId: booking.body.id,
      status: 'received',
      problemSummary: 'Vetro rotto, touch funzionante',
      intakeAt: env.clock.now().toISOString(),
    });
    env.clock.advance(30 * MINUTE);
    await env.gest('POST', `${g}/repairs/${ref}/events`, { eventId: 'e1', status: 'diagnosis', occurredAt: env.clock.now().toISOString(), technicianName: 'Luca' });
    token = await fresh();
    const repairs = await env.call('GET', '/v1/repairs', { token });
    const repairId: string = repairs.body[0].id;
    let repair = await env.call('GET', `/v1/repairs/${repairId}`, { token });
    expect(repair.body.status).toBe('diagnosis');
    expect(repair.body.events.map((e: { status: string }) => e.status)).toEqual(['received', 'diagnosis']);
    expect((await env.call('GET', `/v1/bookings/${booking.body.id}`, { token })).body.status).toBe('completed');

    // 3. preventivo, approvazione, pagamento, consegna con garanzia
    const priceRow = await env.store.table('price_list_items').findOne({ sku: 'IP13-SCR-PRE' });
    await env.gest('POST', `${g}/repairs/${ref}/quotes`, {
      version: 1,
      validUntil: new Date(env.clock.now().getTime() + 7 * DAY).toISOString(),
      lines: [
        { kind: 'part', description: 'Display premium iPhone 13', partTier: 'premium', unitPriceCents: priceRow!.price_cents, warrantyMonths: 12 },
        { kind: 'labor', description: 'Manodopera', unitPriceCents: 2000 },
      ],
    });
    repair = await env.call('GET', `/v1/repairs/${repairId}`, { token });
    expect(repair.body.status).toBe('awaiting_approval');
    const total = repair.body.quote.totalCents;
    expect(total).toBe(priceRow!.price_cents + 2000);
    await env.call('POST', `/v1/repairs/${repairId}/quote/decision`, { token, body: { quoteVersion: 1, decision: 'approve' } });
    const intent = await env.call('POST', '/v1/payments/intents', { token, body: { purpose: 'repair', referenceId: repairId, idempotencyKey: 'laura-pay-000001' } });
    expect(intent.body.amountCents).toBe(total);
    await env.call('POST', `/v1/payments/${intent.body.paymentId}/demo-confirm`, { token, body: { outcome: 'success' } });

    for (const [id, status] of [
      ['e2', 'in_repair'],
      ['e3', 'testing'],
      ['e4', 'ready'],
    ] as const) {
      env.clock.advance(HOUR);
      await env.gest('POST', `${g}/repairs/${ref}/events`, { eventId: id, status, occurredAt: env.clock.now().toISOString() });
    }
    token = await fresh();
    repair = await env.call('GET', `/v1/repairs/${repairId}`, { token });
    const code = repair.body.pickup.code;
    expect((await env.gest('POST', `${g}/repairs/${ref}/verify-pickup`, { code })).body.valid).toBe(true);
    env.clock.advance(HOUR);
    await env.gest('POST', `${g}/repairs/${ref}/events`, { eventId: 'e5', status: 'delivered', occurredAt: env.clock.now().toISOString() });

    token = await fresh();
    const docs = await env.call('GET', '/v1/documents', { token });
    const kinds = (docs.body as { kind: string }[]).map((d) => d.kind).sort();
    expect(kinds).toEqual(['receipt', 'warranty']);
    for (const d of docs.body as { id: string }[]) {
      const link = await env.call('POST', `/v1/documents/${d.id}/link`, { token });
      const url = new URL(link.body.url);
      const file = await env.call('GET', url.pathname + url.search);
      expect(file.status).toBe(200);
      expect(Buffer.from(file.body as Uint8Array).subarray(0, 5).toString()).toBe('%PDF-');
    }
    const passport = await env.call('GET', `/v1/devices/${device.body.id}`, { token });
    expect(passport.body.warranties.some((w: { kind: string; active: boolean }) => w.kind === 'shop' && w.active)).toBe(true);
    expect(passport.body.totalSpentCents).toBe(total);

    // 4. un altro cliente non vede nulla di tutto questo
    const marco = await env.marco();
    for (const path of [`/v1/repairs/${repairId}`, `/v1/devices/${device.body.id}`, `/v1/bookings/${booking.body.id}`, `/v1/payments/${intent.body.paymentId}`]) {
      expect((await env.call('GET', path, { token: marco })).status).toBe(404);
    }

    // 5. tutte le push: niente dati sensibili, deep link validi verso schermate esistenti
    const mine = env.push.sent.filter((m) => m.to === pushToken);
    expect(mine.length, mine.map((m) => m.title + ' | ' + m.body).join('\n')).toBeGreaterThanOrEqual(8);
    for (const m of mine) {
      const text = `${m.title} ${m.body} ${JSON.stringify(m.data)}`;
      for (const secret of [code, 'F2LXK9Q8N0P1', '356938035643809', email]) expect(text).not.toContain(secret);
      expect(isSafePushText(`${m.title} ${m.body}`)).toBe(true);
      expect(parseDeepLink(m.data.deepLink)).toMatch(/^\/(prenotazioni\/|riparazioni\/|documenti$)/);
    }
    const readyPush = mine.find((m) => m.title === 'Il tuo dispositivo è pronto')!;
    expect(parseDeepLink(readyPush.data.deepLink)).toBe(`/riparazioni/${repairId}`);
  });
});
