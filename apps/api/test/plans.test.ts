import { describe, expect, it } from 'vitest';
import { runSubscriptionJobs } from '../src/domain/plans';
import { DAY } from '../src/lib/time';
import { registerPush, setup } from './helpers';

const TERMS = '2026-12';

describe('listino piani', () => {
  it('prezzi dal backend, annuale = 10 mensilità, nessun riferimento ad assicurazioni', async () => {
    const env = await setup();
    const res = await env.call('GET', '/v1/plans');
    expect(res.status).toBe(200);
    const byCode = Object.fromEntries((res.body as { code: string; monthlyCents: number; yearlyCents: number; maxDevices: number }[]).map((p) => [p.code, p]));
    expect(Object.keys(byCode)).toEqual(expect.arrayContaining(['base', 'plus', 'famiglia', 'business', 'business_web', 'extra_device']));
    expect(byCode.base).toMatchObject({ monthlyCents: 690, yearlyCents: 6900 });
    expect(byCode.plus).toMatchObject({ monthlyCents: 1290, yearlyCents: 12900 });
    expect(byCode.famiglia).toMatchObject({ monthlyCents: 1990, yearlyCents: 19900, maxDevices: 4 });
    expect(byCode.business).toMatchObject({ monthlyCents: 4900, yearlyCents: 49000, maxDevices: 5 });
    expect(byCode.business_web).toMatchObject({ monthlyCents: 9900, yearlyCents: 99000 });
    expect(byCode.extra_device).toMatchObject({ monthlyCents: 800, yearlyCents: 8000 });
    for (const p of Object.values(byCode)) expect(p.yearlyCents).toBe(p.monthlyCents * 10);
    for (const p of res.body as { name: string; tagline: string; benefits: unknown[]; legalNote: string }[]) {
      // il piano del negozio non si presenta mai come assicurazione…
      expect(JSON.stringify([p.name, p.tagline, p.benefits])).not.toMatch(/assicura|polizza|furto|danni accidentali/i);
      // …e lo dice esplicitamente nella nota legale
      expect(p.legalNote).toMatch(/non è una polizza assicurativa/);
    }

    // un prezzo cambiato nel backend si vede subito
    const plan = await env.store.table('plans').findOne({ code: 'base' });
    await env.store.table('plans').update(plan!.id, { monthly_cents: 790, yearly_cents: 7900 });
    const after = await env.call('GET', '/v1/plans');
    expect(after.body.find((p: { code: string }) => p.code === 'base').monthlyCents).toBe(790);
  });
});

describe('sottoscrizione', () => {
  it('attivazione dopo il pagamento, contratto PDF, copertura sul dispositivo', async () => {
    const env = await setup();
    const token = await env.marco();
    const device = (await env.store.table('devices').findMany({ owner_user_id: env.ids.marco! }))[0]!;
    const res = await env.call('POST', '/v1/subscriptions', { token, body: { planCode: 'base', interval: 'year', deviceIds: [device.id], acceptedTermsVersion: TERMS } });
    expect(res.status).toBe(201);
    expect(res.body.subscription.status).toBe('incomplete');
    expect(res.body.payment.amountCents).toBe(6900);

    const paid = await env.call('POST', `/v1/payments/${res.body.payment.paymentId}/demo-confirm`, { token, body: { outcome: 'success' } });
    expect(paid.body.status).toBe('succeeded');
    const subs = await env.call('GET', '/v1/subscriptions', { token });
    expect(subs.body[0].status).toBe('active');
    expect(subs.body[0].currentPeriodEnd).toBeTruthy();
    const docs = await env.call('GET', '/v1/documents', { token });
    const kinds = (docs.body as { kind: string }[]).map((d) => d.kind);
    expect(kinds).toEqual(expect.arrayContaining(['plan_contract', 'receipt']));

    const devices = await env.call('GET', '/v1/devices', { token });
    expect(devices.body.find((d: { id: string }) => d.id === device.id).coveredBy.planName).toBe('Base');
  });

  it('limiti: numero di dispositivi, dispositivo già coperto, termini aggiornati, extra senza piano', async () => {
    const env = await setup();
    const token = await env.giulia();
    const devices = (await env.store.table('devices').findMany({ owner_user_id: env.ids.giulia! })).map((d) => d.id);
    const tooMany = await env.call('POST', '/v1/subscriptions', { token, body: { planCode: 'base', interval: 'month', deviceIds: devices, acceptedTermsVersion: TERMS } });
    expect(tooMany.status).toBe(422);
    const covered = await env.call('POST', '/v1/subscriptions', { token, body: { planCode: 'base', interval: 'month', deviceIds: [env.ids.iphone], acceptedTermsVersion: TERMS } });
    expect(covered.status).toBe(409);
    const oldTerms = await env.call('POST', '/v1/subscriptions', { token, body: { planCode: 'base', interval: 'month', deviceIds: [env.ids.mac], acceptedTermsVersion: '2025-01' } });
    expect(oldTerms.status).toBe(409);
    const marco = await env.marco();
    const marcoDevice = (await env.store.table('devices').findMany({ owner_user_id: env.ids.marco! }))[0]!;
    const addon = await env.call('POST', '/v1/subscriptions', {
      token: marco,
      body: { planCode: 'extra_device', interval: 'month', deviceIds: [marcoDevice.id], acceptedTermsVersion: TERMS },
    });
    expect(addon.status).toBe(409);
  });

  it('recesso entro 14 giorni senza vantaggi usati: rimborso integrale', async () => {
    const env = await setup();
    const token = await env.marco();
    const device = (await env.store.table('devices').findMany({ owner_user_id: env.ids.marco! }))[0]!;
    const res = await env.call('POST', '/v1/subscriptions', { token, body: { planCode: 'plus', interval: 'month', deviceIds: [device.id], acceptedTermsVersion: TERMS } });
    await env.call('POST', `/v1/payments/${res.body.payment.paymentId}/demo-confirm`, { token, body: { outcome: 'success' } });
    const cancel = await env.call('POST', `/v1/subscriptions/${res.body.subscription.id}/cancel`, { token });
    expect(cancel.status).toBe(200);
    expect(cancel.body.subscription.status).toBe('cancelled');
    expect(cancel.body.message).toMatch(/rimbors/);
    expect(env.payments.refunds.length).toBe(1);
  });

  it('disdetta con vantaggi già usati: resta attivo fino a fine periodo', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('POST', `/v1/subscriptions/${env.ids.subscription}/cancel`, { token });
    expect(res.body.subscription.status).toBe('active');
    expect(res.body.subscription.cancelAtPeriodEnd).toBe(true);
    expect(env.payments.refunds.length).toBe(0);
  });

  it('rinnovo non pagato: periodo di tolleranza, poi sospensione con avviso', async () => {
    const env = await setup();
    const token = await env.marco();
    const push = await registerPush(env, token);
    const device = (await env.store.table('devices').findMany({ owner_user_id: env.ids.marco! }))[0]!;
    const res = await env.call('POST', '/v1/subscriptions', { token, body: { planCode: 'base', interval: 'month', deviceIds: [device.id], acceptedTermsVersion: TERMS } });
    await env.call('POST', `/v1/payments/${res.body.payment.paymentId}/demo-confirm`, { token, body: { outcome: 'success' } });
    // il rinnovo fallisce (con Stripe arriverebbe dal webhook)
    const { markSubscriptionPastDue } = await import('../src/domain/plans');
    await markSubscriptionPastDue(env.ctx, res.body.subscription.id);
    expect((await env.store.table('subscriptions').get(res.body.subscription.id))!.status).toBe('past_due');
    env.clock.advance(8 * DAY);
    await runSubscriptionJobs(env.ctx);
    expect((await env.store.table('subscriptions').get(res.body.subscription.id))!.status).toBe('suspended');
    expect(env.push.sent.some((m) => m.to === push && m.title === 'Piano sospeso')).toBe(true);
  });
});
