import { parseDeepLink } from '@bottega/shared';
import { describe, expect, it } from 'vitest';
import { DAY, HOUR } from '../src/lib/time';
import { runAllJobs } from '../src/domain/jobs';
import { DEVICE, firstSlot, lastPushTo, registerPush, setup, type TestEnv } from './helpers';

/** Nuovo cliente con un iPhone e un token push registrato. */
export async function newCustomer(env: TestEnv, email = 'cliente@example.com') {
  const reg = await env.call('POST', '/v1/auth/register', {
    body: { email, password: 'Passw0rdSicura', fullName: 'Sara Neri', device: DEVICE, acceptedTermsVersion: '2026-12' },
  });
  expect(reg.status).toBe(201);
  const token = reg.body.accessToken as string;
  const pushToken = await registerPush(env, token);
  const dev = await env.call('POST', '/v1/devices', {
    token,
    body: { category: 'iphone', model: 'iPhone 13', capacityGb: 128, serial: 'f2lxk9q8n0p1', imei: '35 693803 564380 9', purchaseDate: '2023-05-02' },
  });
  expect(dev.status).toBe(201);
  return { token, pushToken, deviceId: dev.body.id as string, userId: reg.body.user.id as string };
}

describe('prenotazione', () => {
  it('mostra solo orari futuri, nei giorni e negli orari di apertura', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('GET', `/v1/slots?locationId=${env.ids.location}&serviceMode=in_store&days=7`, { token });
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(5);
    for (const s of res.body as { startsAt: string }[]) {
      expect(new Date(s.startsAt).getTime()).toBeGreaterThan(env.clock.now().getTime());
      const local = new Date(s.startsAt).toLocaleString('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', hour: '2-digit', minute: '2-digit' });
      expect(local).not.toMatch(/domenica/);
    }
  });

  it('stima di prezzo dal listino del backend, con fascia e qualità dei ricambi', async () => {
    const env = await setup();
    const c = await newCustomer(env);
    const est = await env.call('GET', `/v1/estimate?deviceId=${c.deviceId}&problemCategory=screen`, { token: c.token });
    expect(est.status).toBe(200);
    expect(est.body.available).toBe(true);
    const row = await env.store.table('price_list_items').findOne({ sku: 'IP13-SCR-PRE' });
    expect(est.body.options.map((o: { priceCents: number }) => o.priceCents)).toContain(row!.price_cents);
    // cambiando il listino lato server cambia la stima, senza toccare l'app
    await env.store.table('price_list_items').update(row!.id, { price_cents: 14500 });
    const est2 = await env.call('GET', `/v1/estimate?deviceId=${c.deviceId}&problemCategory=screen`, { token: c.token });
    expect(est2.body.options.map((o: { priceCents: number }) => o.priceCents)).toContain(14500);
  });

  it('nuovo cliente: aggiunge un iPhone, prenota, riceve conferma e promemoria push', async () => {
    const env = await setup();
    const c = await newCustomer(env);
    const slot = await firstSlot(env, c.token, env.ids.location!);
    const res = await env.call('POST', '/v1/bookings', {
      token: c.token,
      body: { deviceId: c.deviceId, problemCategory: 'battery', problemDescription: 'Si scarica entro pranzo', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id },
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('confirmed');
    expect(res.body.checklist.join(' ')).toMatch(/backup/i);
    expect(res.body.estimate.minCents).toBeGreaterThan(0);

    const confirm = lastPushTo(env, c.pushToken)!;
    expect(confirm.title).toBe('Prenotazione confermata');
    expect(confirm.body).toContain('iPhone 13');
    expect(parseDeepLink(confirm.data.deepLink)).toBe(`/prenotazioni/${res.body.id}`);
    // il gestionale ha ricevuto la prenotazione
    expect(env.gestionale.log.some((l) => l.kind === 'booking.create')).toBe(true);

    // promemoria: il job lo invia una sola volta, tra 24 e 1 ora prima
    env.clock.set(new Date(new Date(res.body.startsAt).getTime() - 20 * HOUR));
    await runAllJobs(env.ctx);
    await runAllJobs(env.ctx);
    const reminders = env.push.sent.filter((m) => m.to === c.pushToken && m.title === 'Promemoria appuntamento');
    expect(reminders.length).toBe(1);
    expect(reminders[0]!.body).toMatch(/backup/);

    // anche nel centro notifiche in app
    const token = (await env.login('cliente@example.com', 'Passw0rdSicura')).accessToken;
    const inbox = await env.call('GET', '/v1/notifications', { token });
    const types = (inbox.body.items as { type: string }[]).map((n) => n.type);
    expect(types).toEqual(expect.arrayContaining(['booking.confirmed', 'booking.reminder']));
  });

  it('non accetta due appuntamenti futuri per lo stesso dispositivo né uno per un dispositivo già in laboratorio', async () => {
    const env = await setup();
    const c = await newCustomer(env);
    const slot = await firstSlot(env, c.token, env.ids.location!);
    const body = { deviceId: c.deviceId, problemCategory: 'battery', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id };
    expect((await env.call('POST', '/v1/bookings', { token: c.token, body })).status).toBe(201);
    expect((await env.call('POST', '/v1/bookings', { token: c.token, body })).status).toBe(409);

    const giulia = await env.giulia();
    const busy = await env.call('POST', '/v1/bookings', { token: giulia, body: { ...body, deviceId: env.ids.iphone } });
    expect(busy.status).toBe(409);
  });

  it('sposta, annulla e scarica l’evento calendario', async () => {
    const env = await setup();
    const c = await newCustomer(env);
    const res = await env.call('GET', `/v1/slots?locationId=${env.ids.location}&serviceMode=in_store&days=7`, { token: c.token });
    const [s1, , s3] = res.body as { id: string; startsAt: string }[];
    const created = await env.call('POST', '/v1/bookings', {
      token: c.token,
      body: { deviceId: c.deviceId, problemCategory: 'screen', locationId: env.ids.location, serviceMode: 'in_store', slotId: s1!.id },
    });
    const id = created.body.id;
    const moved = await env.call('PATCH', `/v1/bookings/${id}`, { token: c.token, body: { slotId: s3!.id } });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body.startsAt).toBe(s3!.startsAt);
    // stessa sede e modalità soltanto
    const other = await env.call('PATCH', `/v1/bookings/${id}`, { token: c.token, body: { slotId: `${env.ids.location}|courier|${s3!.startsAt}` } });
    expect(other.status).toBe(422);

    const link = await env.call('POST', `/v1/bookings/${id}/calendar-link`, { token: c.token });
    const url = new URL(link.body.url);
    const ics = await env.call('GET', url.pathname + url.search);
    expect(ics.status).toBe(200);
    expect(ics.headers.get('content-type')).toContain('text/calendar');
    expect(ics.body).toContain('BEGIN:VEVENT');
    expect(ics.body).toContain('\r\n');
    expect(ics.body).not.toMatch(/F2LXK9Q8N0P1|356938035643809/);

    const cancelled = await env.call('POST', `/v1/bookings/${id}/cancel`, { token: c.token });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');
    expect(env.gestionale.log.some((l) => l.kind === 'booking.cancel')).toBe(true);
  });

  it('a meno di 2 ore non si modifica dall’app', async () => {
    const env = await setup();
    const c = await newCustomer(env);
    const slot = await firstSlot(env, c.token, env.ids.location!);
    const created = await env.call('POST', '/v1/bookings', {
      token: c.token,
      body: { deviceId: c.deviceId, problemCategory: 'screen', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id },
    });
    env.clock.set(new Date(new Date(created.body.startsAt).getTime() - HOUR));
    const token = (await env.login('cliente@example.com', 'Passw0rdSicura')).accessToken;
    const res = await env.call('POST', `/v1/bookings/${created.body.id}/cancel`, { token });
    expect(res.status).toBe(409);
    const view = await env.call('GET', `/v1/bookings/${created.body.id}`, { token });
    expect(view.body.canCancel).toBe(false);
  });

  it('il check-in demo crea la riparazione e chiude la prenotazione', async () => {
    const env = await setup();
    const c = await newCustomer(env);
    const slot = await firstSlot(env, c.token, env.ids.location!);
    const created = await env.call('POST', '/v1/bookings', {
      token: c.token,
      body: { deviceId: c.deviceId, problemCategory: 'screen', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id },
    });
    env.clock.advance(DAY);
    const token = (await env.login('cliente@example.com', 'Passw0rdSicura')).accessToken;
    const checkIn = await env.call('POST', `/v1/demo/bookings/${created.body.id}/check-in`, { token });
    expect(checkIn.status).toBe(201);
    const booking = await env.call('GET', `/v1/bookings/${created.body.id}`, { token });
    expect(booking.body.status).toBe('completed');
    const repairs = await env.call('GET', '/v1/repairs', { token });
    expect(repairs.body[0].status).toBe('received');
  });
});
