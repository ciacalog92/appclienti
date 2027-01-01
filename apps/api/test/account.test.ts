import { describe, expect, it } from 'vitest';
import { DEMO_PASSWORD, DEMO_USERS } from '../src/seed/demo';
import { DAY } from '../src/lib/time';
import { DEVICE, firstSlot, registerPush, setup } from './helpers';

const REF = 'SEED-BT-2026-0142';

describe('esportazione dati', () => {
  it('contiene i dati del cliente, compresi seriale e IMEI completi, e nessun segreto', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('GET', '/v1/me/export', { token });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('attachment');
    const text = JSON.stringify(res.body);
    expect(text).toContain(DEMO_USERS.giulia.email);
    expect(text).toContain('G7XQ2LMN4P');
    expect(text).toContain('356938035643809');
    expect(text).not.toMatch(/scrypt\$|refresh_hash|code_hash|pickup_code/);
    expect(text).not.toContain(DEMO_USERS.marco.email);
    const audit = await env.store.table('audit_log').findMany({ action: 'privacy.export' });
    expect(audit.length).toBe(1);
  });
});

describe('cancellazione account', () => {
  it('serve la conferma esplicita e la password', async () => {
    const env = await setup();
    const token = await env.marco();
    expect((await env.call('DELETE', '/v1/me', { token, body: { password: DEMO_PASSWORD } })).status).toBe(422);
    expect((await env.call('DELETE', '/v1/me', { token, body: { confirm: 'ELIMINA', password: 'sbagliata' } })).status).toBe(401);
  });

  it('bloccata con una riparazione in corso', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('DELETE', '/v1/me', { token, body: { confirm: 'ELIMINA', password: DEMO_PASSWORD } });
    expect(res.status).toBe(409);
  });

  it('cancella i dati personali, chiude sessioni e push, conserva solo i documenti fiscali', async () => {
    const env = await setup();
    const token = await env.giulia();
    await registerPush(env, token);
    // chiude la riparazione in corso: consegnata
    await env.gest('POST', `/v1/integrations/gestionale/repairs/${REF}/events`, { eventId: 'x1', status: 'delivered', occurredAt: env.clock.now().toISOString() });
    // una prenotazione futura sul Mac
    const slot = await firstSlot(env, token, env.ids.location!);
    await env.call('POST', '/v1/bookings', {
      token,
      body: { deviceId: env.ids.mac, problemCategory: 'battery', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id },
    });
    const userId = env.ids.giulia!;
    const fiscalBefore = (await env.store.table('documents').findMany({ owner_user_id: userId })).filter((d) => d.fiscal).length;

    const res = await env.call('DELETE', '/v1/me', { token, body: { confirm: 'ELIMINA', password: DEMO_PASSWORD } });
    expect(res.status).toBe(204);

    // sessione chiusa, impossibile rientrare
    expect((await env.call('GET', '/v1/me', { token })).status).toBe(401);
    const login = await env.call('POST', '/v1/auth/login', { body: { email: DEMO_USERS.giulia.email, password: DEMO_PASSWORD, device: DEVICE } });
    expect(login.status).toBe(401);

    const user = await env.store.table('users').get(userId);
    expect(user).toMatchObject({ email: null, phone: null, password_hash: null, full_name: 'Account eliminato' });
    expect(user!.deleted_at).not.toBeNull();
    expect(await env.store.table('push_tokens').count({ user_id: userId })).toBe(0);
    expect(await env.store.table('notifications').count({ user_id: userId })).toBe(0);
    expect(await env.store.table('support_tickets').count({ user_id: userId })).toBe(0);
    for (const d of await env.store.table('devices').findMany({ owner_user_id: userId })) {
      expect(d.serial_enc).toBeNull();
      expect(d.imei_enc).toBeNull();
      expect(d.archived_at).not.toBeNull();
    }
    const docs = await env.store.table('documents').findMany({ owner_user_id: userId });
    expect(docs.every((d) => d.fiscal)).toBe(true);
    expect(docs.length).toBe(fiscalBefore);
    // prenotazioni future annullate anche nel gestionale; piano chiuso
    expect(env.gestionale.log.some((l) => l.kind === 'booking.cancel')).toBe(true);
    const subs = await env.store.table('subscriptions').findMany({ owner_user_id: userId });
    expect(subs.every((s) => s.status === 'cancelled')).toBe(true);
    // tracciato nel registro
    expect(await env.store.table('audit_log').count({ action: 'privacy.account_deleted' })).toBe(1);

    // la stessa email può registrarsi di nuovo da zero
    const again = await env.call('POST', '/v1/auth/register', {
      body: { email: DEMO_USERS.giulia.email, password: 'Passw0rdSicura', fullName: 'Giulia', device: DEVICE, acceptedTermsVersion: '2026-12' },
    });
    expect(again.status).toBe(201);
    const devices = await env.call('GET', '/v1/devices', { token: again.body.accessToken });
    expect(devices.body).toEqual([]);
  });

  it('account senza password: conferma con codice via email', async () => {
    const env = await setup();
    const res = await env.call('POST', '/v1/auth/oauth', { body: { provider: 'apple', idToken: 'fake:apple:abc123456:solo-apple@example.com', device: DEVICE } });
    const token = res.body.accessToken;
    const challenge = await env.call('POST', '/v1/me/reauth-code', { token });
    expect(challenge.status).toBe(201);
    const code = env.otp.lastCodeFor('solo-apple@example.com')!;
    const del = await env.call('DELETE', '/v1/me', { token, body: { confirm: 'ELIMINA', otpChallengeId: challenge.body.challengeId, otpCode: code } });
    expect(del.status).toBe(204);
    // il collegamento Apple è rimosso: un nuovo accesso crea un account nuovo
    const back = await env.call('POST', '/v1/auth/oauth', { body: { provider: 'apple', idToken: 'fake:apple:abc123456:solo-apple@example.com', device: DEVICE } });
    expect(back.body.user.id).not.toBe(res.body.user.id);
  });
});

describe('profilo e consensi', () => {
  it('modalità senior e consensi con storico', async () => {
    const env = await setup();
    const token = await env.marco();
    const me = await env.call('PATCH', '/v1/me', { token, body: { seniorMode: true } });
    expect(me.body.seniorMode).toBe(true);
    await env.call('PUT', '/v1/me/consents', { token, body: { kind: 'ai_processing', granted: true } });
    env.clock.advance(DAY);
    const fresh = await env.marco();
    const list = await env.call('PUT', '/v1/me/consents', { token: fresh, body: { kind: 'ai_processing', granted: false } });
    expect(list.body.find((c: { kind: string }) => c.kind === 'ai_processing').granted).toBe(false);
    // registro append-only: entrambe le scelte restano
    expect(await env.store.table('consents').count({ user_id: env.ids.marco!, kind: 'ai_processing' })).toBeGreaterThanOrEqual(2);
  });
});
