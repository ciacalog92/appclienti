import { parseDeepLink } from '@bottega/shared';
import { describe, expect, it } from 'vitest';
import { processOutbox } from '../src/domain/jobs';
import { isSafePushText, notify, processPushReceipts, redactSensitive } from '../src/domain/notifications';
import { MINUTE } from '../src/lib/time';
import { DEVICE, firstSlot, lastPushTo, registerPush, setup } from './helpers';

describe('contenuto delle push', () => {
  it('nessun IMEI, seriale, codice o carta nel testo, anche se il cliente li scrive nel nome del modello', async () => {
    const env = await setup();
    const reg = await env.call('POST', '/v1/auth/register', {
      body: { email: 'p@example.com', password: 'Passw0rdSicura', fullName: 'P', device: DEVICE, acceptedTermsVersion: '2026-12' },
    });
    const token = reg.body.accessToken;
    const push = await registerPush(env, token);
    const dev = await env.call('POST', '/v1/devices', {
      token,
      body: { category: 'iphone', model: 'iPhone 13 IMEI 356938035643809 SN F2LXK9Q8N0P1', serial: 'F2LXK9Q8N0P1', imei: '356938035643809' },
    });
    expect(dev.body.serialMasked).not.toContain('F2LXK9Q8N0P1');
    expect(dev.body.imeiMasked).not.toContain('356938035643809');
    const slot = await firstSlot(env, token, env.ids.location!);
    await env.call('POST', '/v1/bookings', {
      token,
      body: { deviceId: dev.body.id, problemCategory: 'battery', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id },
    });
    const p = lastPushTo(env, push)!;
    const text = `${p.title} ${p.body} ${JSON.stringify(p.data)}`;
    expect(text).not.toContain('356938035643809');
    expect(text).not.toContain('F2LXK9Q8N0P1');
    expect(isSafePushText(p.body)).toBe(true);
  });

  it('redazione: carte, IMEI, seriali e codici a 6 cifre', () => {
    const t = redactSensitive('Carta 4111 1111 1111 1111, IMEI 356938035643809, SN C02XK1ABJG5H, codice 483920');
    expect(t).not.toMatch(/4111 1111|356938035643809|C02XK1ABJG5H|483920/);
  });

  it('il payload contiene solo id, tipo e un deep link consentito; ogni push è anche nel centro notifiche', async () => {
    const env = await setup();
    const token = await env.giulia();
    await registerPush(env, token);
    // una sequenza realistica di eventi
    await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { token, body: { quoteVersion: 1, decision: 'approve' } });
    for (let i = 0; i < 6; i++) await env.call('POST', `/v1/demo/repairs/${env.ids.repairQuote}/advance`, { token });
    expect(env.push.sent.length).toBeGreaterThan(2);
    const inbox = await env.call('GET', '/v1/notifications', { token });
    const ids = new Set((inbox.body.items as { id: string }[]).map((n) => n.id));
    for (const m of env.push.sent) {
      expect(Object.keys(m.data).sort()).toEqual(['deepLink', 'notificationId', 'type'].filter((k) => k in m.data).sort());
      expect(Object.keys(m.data).every((k) => ['deepLink', 'notificationId', 'type'].includes(k))).toBe(true);
      expect(ids.has(m.data.notificationId!)).toBe(true);
      if (m.data.deepLink) expect(parseDeepLink(m.data.deepLink)).not.toBeNull();
      expect(isSafePushText(`${m.title} ${m.body}`)).toBe(true);
    }
  });

  it('i deep link fuori elenco vengono scartati dall’app', () => {
    expect(parseDeepLink('bottegatech://riparazioni/abc-123')).toBe('/riparazioni/abc-123');
    expect(parseDeepLink('bottegatech://impostazioni/account/elimina')).toBeNull();
    expect(parseDeepLink('https://evil.example/riparazioni/1')).toBeNull();
    expect(parseDeepLink('bottegatech://riparazioni/../impostazioni')).toBeNull();
    expect(parseDeepLink('javascript:alert(1)')).toBeNull();
  });
});

describe('token push', () => {
  it('registrazione, revoca e token non validi', async () => {
    const env = await setup();
    const token = await env.giulia();
    const bad = await env.call('POST', '/v1/push-tokens', { token, body: { token: 'not-a-push-token', platform: 'ios' } });
    expect(bad.status).toBe(422);
    const push = await registerPush(env, token);
    await notify(env.ctx, { userId: env.ids.giulia!, type: 'support.reply', path: '/assistenza' });
    expect(env.push.sent.filter((m) => m.to === push).length).toBe(1);
    expect((await env.call('DELETE', '/v1/push-tokens', { token, body: { token: push } })).status).toBe(204);
    await notify(env.ctx, { userId: env.ids.giulia!, type: 'support.reply', path: '/assistenza' });
    expect(env.push.sent.filter((m) => m.to === push).length).toBe(1);
  });

  it('il logout revoca il token del dispositivo; lo stesso telefono può passare a un altro account', async () => {
    const env = await setup();
    const giulia = await env.giulia();
    const push = await registerPush(env, giulia);
    await env.call('POST', '/v1/auth/logout', { token: giulia });
    await notify(env.ctx, { userId: env.ids.giulia!, type: 'support.reply', path: '/assistenza' });
    expect(env.push.sent.length).toBe(0);

    const marco = await env.marco();
    await registerPush(env, marco, push);
    await notify(env.ctx, { userId: env.ids.giulia!, type: 'support.reply', path: '/assistenza' });
    await notify(env.ctx, { userId: env.ids.marco!, type: 'support.reply', path: '/assistenza' });
    expect(env.push.sent.length).toBe(1);
  });

  it('DeviceNotRegistered revoca il token', async () => {
    const env = await setup();
    const token = await env.giulia();
    const push = await registerPush(env, token);
    env.push.failTokens.add(push);
    await notify(env.ctx, { userId: env.ids.giulia!, type: 'support.reply', path: '/assistenza' });
    const row = await env.store.table('push_tokens').findOne({ token: push });
    expect(row!.revoked_at).not.toBeNull();
  });
});

describe('consensi', () => {
  it('il marketing parte solo con consenso separato e al massimo 2 volte in 30 giorni', async () => {
    const env = await setup();
    const token = await env.marco();
    await registerPush(env, token);
    const offer = { userId: env.ids.marco!, type: 'marketing.offer' as const, params: { title: 'Offerta', body: 'Pellicola in omaggio' }, path: '/piani' };
    expect(await notify(env.ctx, offer)).toBeNull();
    await env.call('PUT', '/v1/me/consents', { token, body: { kind: 'marketing', granted: true } });
    expect(await notify(env.ctx, offer)).not.toBeNull();
    expect(await notify(env.ctx, offer)).not.toBeNull();
    expect(await notify(env.ctx, offer)).toBeNull();
    expect(env.push.sent.filter((m) => m.title === 'Offerta').length).toBe(2);
  });

  it('senza consenso alle notifiche di servizio resta solo il centro notifiche in app', async () => {
    const env = await setup();
    const token = await env.marco();
    await registerPush(env, token);
    await env.call('PUT', '/v1/me/consents', { token, body: { kind: 'service_notifications', granted: false } });
    const n = await notify(env.ctx, { userId: env.ids.marco!, type: 'support.reply', path: '/assistenza' });
    expect(n!.push_status).toBe('skipped');
    expect(env.push.sent.length).toBe(0);
    const inbox = await env.call('GET', '/v1/notifications', { token });
    expect(inbox.body.items.some((i: { id: string }) => i.id === n!.id)).toBe(true);
  });
});

describe('centro notifiche', () => {
  it('conteggio non lette e lettura', async () => {
    const env = await setup();
    const token = await env.giulia();
    const before = (await env.call('GET', '/v1/notifications/unread-count', { token })).body.count;
    const n = await notify(env.ctx, { userId: env.ids.giulia!, type: 'support.reply', path: '/assistenza' });
    expect((await env.call('GET', '/v1/notifications/unread-count', { token })).body.count).toBe(before + 1);
    await env.call('POST', `/v1/notifications/${n!.id}/read`, { token });
    expect((await env.call('GET', '/v1/notifications/unread-count', { token })).body.count).toBe(before);
    await env.call('POST', '/v1/notifications/read-all', { token });
    expect((await env.call('GET', '/v1/notifications/unread-count', { token })).body.count).toBe(0);
  });
});

describe('fallback SMS/WhatsApp per «pronto per il ritiro»', () => {
  async function readyEvent(env: Awaited<ReturnType<typeof setup>>) {
    const repair = await env.store.table('repairs').get(env.ids.repairQuote!);
    // riporta la riparazione di Giulia in lavorazione e poi pronta
    await env.gest('POST', `/v1/integrations/gestionale/repairs/${repair!.gestionale_ref}/events`, {
      eventId: 'evt-ready-1',
      status: 'ready',
      occurredAt: env.clock.now().toISOString(),
    });
  }

  it('push non consegnata dopo 15 minuti → messaggio di riserva tramite gestionale', async () => {
    const env = await setup();
    const token = await env.giulia();
    const push = await registerPush(env, token);
    env.push.undeliveredTokens.add(push);
    await readyEvent(env);
    expect(lastPushTo(env, push)!.title).toBe('Il tuo dispositivo è pronto');

    env.clock.advance(10 * MINUTE);
    expect((await processPushReceipts(env.ctx)).fallbacks).toBe(0);
    env.clock.advance(6 * MINUTE);
    expect((await processPushReceipts(env.ctx)).fallbacks).toBe(1);
    await processOutbox(env.ctx);
    const sms = env.gestionale.log.find((l) => l.kind === 'fallback');
    expect(sms).toBeTruthy();
    const payload = sms!.payload as { text: string; phone: string };
    expect(payload.text).toContain('pronto');
    expect(payload.phone).toBe('+393330000001');
    const fresh = (await env.login('demo@bottegatech.example')).accessToken;
    const repair = await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token: fresh });
    expect(repair.body.pickup.code).toBeTruthy();
    expect(payload.text).not.toContain(repair.body.pickup.code); // il codice di ritiro resta solo nell'app
  });

  it('push consegnata → nessun messaggio di riserva', async () => {
    const env = await setup();
    const token = await env.giulia();
    await registerPush(env, token);
    await readyEvent(env);
    env.clock.advance(16 * MINUTE);
    expect((await processPushReceipts(env.ctx)).fallbacks).toBe(0);
    await processOutbox(env.ctx);
    expect(env.gestionale.log.some((l) => l.kind === 'fallback')).toBe(false);
  });

  it('nessun token registrato → messaggio di riserva subito in coda', async () => {
    const env = await setup();
    await readyEvent(env);
    await processOutbox(env.ctx);
    expect(env.gestionale.log.some((l) => l.kind === 'fallback')).toBe(true);
  });
});

