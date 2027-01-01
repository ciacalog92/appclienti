import { describe, expect, it } from 'vitest';
import { DEMO_USERS } from '../src/seed/demo';
import { MINUTE } from '../src/lib/time';
import { DEVICE, setup } from './helpers';

const TERMS = '2026-12';

describe('registrazione e accesso', () => {
  it('registra un nuovo cliente e restituisce sessione e profilo', async () => {
    const env = await setup();
    const res = await env.call('POST', '/v1/auth/register', {
      body: { email: 'Nuovo@Example.com ', password: 'Passw0rdSicura', fullName: 'Anna Verdi', device: DEVICE, acceptedTermsVersion: TERMS },
    });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('nuovo@example.com');
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toContain('.');
    const me = await env.call('GET', '/v1/me', { token: res.body.accessToken });
    expect(me.status).toBe(200);
    expect(me.body.fullName).toBe('Anna Verdi');
    // la password non viene mai restituita né salvata in chiaro
    const row = await env.store.table('users').findOne({ email: 'nuovo@example.com' });
    expect(row?.password_hash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(me.body)).not.toContain('Passw0rdSicura');
  });

  it('rifiuta password deboli, email doppie e termini non aggiornati', async () => {
    const env = await setup();
    const weak = await env.call('POST', '/v1/auth/register', {
      body: { email: 'a@example.com', password: 'corta', fullName: 'A', device: DEVICE, acceptedTermsVersion: TERMS },
    });
    expect(weak.status).toBe(422);
    const dup = await env.call('POST', '/v1/auth/register', {
      body: { email: DEMO_USERS.giulia.email, password: 'Passw0rdSicura', fullName: 'X', device: DEVICE, acceptedTermsVersion: TERMS },
    });
    expect(dup.status).toBe(409);
    const oldTerms = await env.call('POST', '/v1/auth/register', {
      body: { email: 'b@example.com', password: 'Passw0rdSicura', fullName: 'B', device: DEVICE, acceptedTermsVersion: '2020-01' },
    });
    expect(oldTerms.status).toBeGreaterThanOrEqual(400);
  });

  it('login errato non rivela se l’email esiste', async () => {
    const env = await setup();
    const wrongPass = await env.call('POST', '/v1/auth/login', { body: { email: DEMO_USERS.giulia.email, password: 'sbagliata', device: DEVICE } });
    const noUser = await env.call('POST', '/v1/auth/login', { body: { email: 'nessuno@example.com', password: 'sbagliata', device: DEVICE } });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.body.error.message).toBe(noUser.body.error.message);
  });

  it('senza token o con token falso le API rispondono 401', async () => {
    const env = await setup();
    expect((await env.call('GET', '/v1/devices')).status).toBe(401);
    expect((await env.call('GET', '/v1/devices', { token: 'abc.def.ghi' })).status).toBe(401);
  });

  it('il token di accesso scade dopo 15 minuti', async () => {
    const env = await setup();
    const token = await env.giulia();
    env.clock.advance(16 * MINUTE);
    expect((await env.call('GET', '/v1/me', { token })).status).toBe(401);
  });
});

describe('refresh token', () => {
  it('ruota il token e rileva il riuso chiudendo la sessione', async () => {
    const env = await setup();
    const first = await env.login(DEMO_USERS.giulia.email);
    const r1 = await env.call('POST', '/v1/auth/refresh', { body: { refreshToken: first.refreshToken } });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(first.refreshToken);

    // riuso immediato (es. due richieste in parallelo): rifiutato ma la sessione resta valida
    const parallel = await env.call('POST', '/v1/auth/refresh', { body: { refreshToken: first.refreshToken } });
    expect(parallel.status).toBe(401);
    expect((await env.call('GET', '/v1/me', { token: r1.body.accessToken })).status).toBe(200);

    // riuso dopo il periodo di tolleranza: possibile furto, sessione chiusa
    env.clock.advance(MINUTE);
    const reuse = await env.call('POST', '/v1/auth/refresh', { body: { refreshToken: first.refreshToken } });
    expect(reuse.status).toBe(401);
    expect((await env.call('GET', '/v1/me', { token: r1.body.accessToken })).status).toBe(401);
    const r2 = await env.call('POST', '/v1/auth/refresh', { body: { refreshToken: r1.body.refreshToken } });
    expect(r2.status).toBe(401);
  });

  it('logout chiude solo la sessione corrente; logout-all le chiude tutte', async () => {
    const env = await setup();
    const a = await env.login(DEMO_USERS.giulia.email);
    const b = await env.login(DEMO_USERS.giulia.email);
    const c = await env.login(DEMO_USERS.giulia.email);

    const sessions = await env.call('GET', '/v1/auth/sessions', { token: a.accessToken });
    expect(sessions.body.length).toBe(3);

    expect((await env.call('POST', '/v1/auth/logout', { token: a.accessToken })).status).toBe(204);
    expect((await env.call('GET', '/v1/me', { token: a.accessToken })).status).toBe(401);
    expect((await env.call('GET', '/v1/me', { token: b.accessToken })).status).toBe(200);

    expect((await env.call('POST', '/v1/auth/logout-all', { token: b.accessToken })).status).toBeLessThan(300);
    expect((await env.call('GET', '/v1/me', { token: b.accessToken })).status).toBe(401);
    expect((await env.call('GET', '/v1/me', { token: c.accessToken })).status).toBe(401);
    expect((await env.call('POST', '/v1/auth/refresh', { body: { refreshToken: c.refreshToken } })).status).toBe(401);
  });

  it('si può chiudere da remoto un’altra sessione', async () => {
    const env = await setup();
    const a = await env.login(DEMO_USERS.giulia.email);
    const b = await env.login(DEMO_USERS.giulia.email);
    const list = await env.call('GET', '/v1/auth/sessions', { token: a.accessToken });
    const other = list.body.find((s: { current: boolean }) => !s.current);
    expect(other).toBeTruthy();
    expect((await env.call('DELETE', `/v1/auth/sessions/${other.id}`, { token: a.accessToken })).status).toBe(204);
    expect((await env.call('GET', '/v1/me', { token: b.accessToken })).status).toBe(401);
    expect((await env.call('GET', '/v1/me', { token: a.accessToken })).status).toBe(200);
  });
});

describe('codici OTP', () => {
  it('accesso via email con codice, anche per un nuovo cliente', async () => {
    const env = await setup();
    const req = await env.call('POST', '/v1/auth/otp/request', { body: { channel: 'email', destination: 'nuova@example.com' } });
    expect(req.status).toBe(201);
    expect(req.body.destinationMasked).not.toContain('nuova@example.com');
    const code = env.otp.lastCodeFor('nuova@example.com')!;
    expect(code).toMatch(/^\d{6}$/);
    const ok = await env.call('POST', '/v1/auth/otp/verify', { body: { challengeId: req.body.challengeId, code, device: DEVICE } });
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('nuova@example.com');
    // un codice si usa una sola volta
    const again = await env.call('POST', '/v1/auth/otp/verify', { body: { challengeId: req.body.challengeId, code, device: DEVICE } });
    expect(again.status).toBe(401);
  });

  it('blocca dopo 5 tentativi errati e limita le richieste', async () => {
    const env = await setup();
    const req = await env.call('POST', '/v1/auth/otp/request', { body: { channel: 'email', destination: DEMO_USERS.giulia.email } });
    const code = env.otp.lastCodeFor(DEMO_USERS.giulia.email)!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await env.call('POST', '/v1/auth/otp/verify', { body: { challengeId: req.body.challengeId, code: wrong, device: DEVICE } });
      expect(r.status).toBe(401);
    }
    const locked = await env.call('POST', '/v1/auth/otp/verify', { body: { challengeId: req.body.challengeId, code, device: DEVICE } });
    expect(locked.status).toBe(429);

    for (let i = 0; i < 4; i++) {
      expect((await env.call('POST', '/v1/auth/otp/request', { body: { channel: 'email', destination: DEMO_USERS.giulia.email } })).status).toBe(201);
    }
    const tooMany = await env.call('POST', '/v1/auth/otp/request', { body: { channel: 'email', destination: DEMO_USERS.giulia.email } });
    expect(tooMany.status).toBe(429);
  });

  it('il codice scade dopo 10 minuti', async () => {
    const env = await setup();
    const req = await env.call('POST', '/v1/auth/otp/request', { body: { channel: 'email', destination: DEMO_USERS.giulia.email } });
    const code = env.otp.lastCodeFor(DEMO_USERS.giulia.email)!;
    env.clock.advance(11 * MINUTE);
    const r = await env.call('POST', '/v1/auth/otp/verify', { body: { challengeId: req.body.challengeId, code, device: DEVICE } });
    expect(r.status).toBe(401);
  });

  it('via SMS non parte nulla verso numeri non verificati, con risposta identica', async () => {
    const env = await setup();
    const unknown = await env.call('POST', '/v1/auth/otp/request', { body: { channel: 'sms', destination: '+39 333 999 9999' } });
    expect(unknown.status).toBe(201);
    expect(env.otp.sent.length).toBe(0);
    const known = await env.call('POST', '/v1/auth/otp/request', { body: { channel: 'sms', destination: '3330000001' } });
    expect(known.status).toBe(201);
    expect(env.otp.sent.length).toBe(1);
    expect(Object.keys(unknown.body).filter((k) => k !== 'demoCode').sort()).toEqual(Object.keys(known.body).filter((k) => k !== 'demoCode').sort());
  });

  it('verifica del telefono dal profilo', async () => {
    const env = await setup();
    const token = await env.marco();
    const start = await env.call('POST', '/v1/me/phone', { token, body: { phone: '347 123 4567' } });
    expect(start.status).toBe(201);
    const code = env.otp.lastCodeFor('+393471234567')!;
    const done = await env.call('POST', '/v1/me/phone/verify', { token, body: { challengeId: start.body.challengeId, code } });
    expect(done.status).toBe(200);
    expect(done.body.phoneVerified).toBe(true);
    // un numero verificato da un altro account non si può prendere
    const giulia = await env.giulia();
    const taken = await env.call('POST', '/v1/me/phone', { token: giulia, body: { phone: '+393471234567' } });
    expect(taken.status).toBe(409);
  });
});

describe('Accedi con Apple / Google', () => {
  it('crea l’account al primo accesso e lo ritrova ai successivi', async () => {
    const env = await setup();
    const idToken = 'fake:apple:000123.abcdef:mela@example.com';
    const first = await env.call('POST', '/v1/auth/oauth', { body: { provider: 'apple', idToken, fullName: 'Paolo Neri', device: DEVICE } });
    expect(first.status).toBe(200);
    const second = await env.call('POST', '/v1/auth/oauth', { body: { provider: 'apple', idToken, device: DEVICE } });
    expect(second.body.user.id).toBe(first.body.user.id);
    expect(second.body.user.fullName).toBe('Paolo Neri');
  });

  it('collega Google a un account esistente con la stessa email verificata', async () => {
    const env = await setup();
    const res = await env.call('POST', '/v1/auth/oauth', {
      body: { provider: 'google', idToken: `fake:google:1098765432:${DEMO_USERS.giulia.email}`, device: DEVICE },
    });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(env.ids.giulia);
  });

  it('rifiuta token non validi', async () => {
    const env = await setup();
    const res = await env.call('POST', '/v1/auth/oauth', { body: { provider: 'google', idToken: 'fake:apple:123456789:x@example.com', device: DEVICE } });
    expect(res.status).toBe(401);
  });
});
