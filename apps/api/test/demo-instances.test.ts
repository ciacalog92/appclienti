import { describe, expect, it } from 'vitest';
import { setup } from './helpers';

/**
 * Su Vercel la demo gira su più istanze, ognuna con la sua memoria. Una sessione
 * aperta su un'istanza deve restare valida sulle altre, altrimenti l'app torna al login.
 */
const SHARED = { JWT_SECRET: 'test-jwt-secret-condiviso-tra-istanze-0123456789' };

describe('demo su più istanze', () => {
  it('i dati demo hanno gli stessi id su ogni istanza', async () => {
    const a = await setup({ stateless: true, family: true, env: SHARED });
    const b = await setup({ stateless: true, family: true, env: SHARED });
    expect(a.ids).toEqual(b.ids);
  });

  it('accesso e refresh funzionano passando da un’istanza all’altra', async () => {
    const a = await setup({ stateless: true, env: SHARED });
    const b = await setup({ stateless: true, env: SHARED });
    const auth = await a.login('demo@bottegatech.example');
    // Un'istanza che non ha mai visto la sessione la riconosce dal token firmato.
    const me = await b.call('GET', '/v1/me', { token: auth.accessToken });
    expect(me.status).toBe(200);
    expect((await b.call('GET', `/v1/repairs/${a.ids.repairQuote}`, { token: auth.accessToken })).status).toBe(200);

    const r1 = await b.call('POST', '/v1/auth/refresh', { body: { refreshToken: auth.refreshToken } });
    expect(r1.status).toBe(200);
    // L'istanza A è rimasta al token precedente, ma accetta quello nuovo.
    const r2 = await a.call('POST', '/v1/auth/refresh', { body: { refreshToken: r1.body.refreshToken } });
    expect(r2.status).toBe(200);
    expect((await a.call('GET', '/v1/home', { token: r2.body.accessToken })).status).toBe(200);
  });

  it('un refresh token manomesso non passa', async () => {
    const a = await setup({ stateless: true, env: SHARED });
    const b = await setup({ stateless: true, env: SHARED });
    const auth = await a.login('demo@bottegatech.example');
    const [sid, secret] = auth.refreshToken.split('.');
    const [, nonce, mac] = secret!.split('~');
    const forged = `${sid}.${b.ids.marco}~${nonce}~${mac}`;
    expect((await b.call('POST', '/v1/auth/refresh', { body: { refreshToken: forged } })).status).toBe(401);
  });

  it('fuori dalla demo le sessioni restano legate al server', async () => {
    const a = await setup({ env: SHARED });
    const b = await setup({ env: SHARED });
    const auth = await a.login('demo@bottegatech.example');
    expect((await b.call('GET', '/v1/me', { token: auth.accessToken })).status).toBe(401);
  });
});
