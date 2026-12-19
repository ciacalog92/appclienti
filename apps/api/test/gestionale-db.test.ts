import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { normalizeLinkCode } from '../src/domain/gestionale-link';
import { DbGestionale } from '../src/infra/gestionale/db';
import type { SchedaGestionale } from '../src/infra/gestionale/types';
import { EmailOtpSender } from '../src/infra/otp/email';
import { setup } from './helpers';

const APP_KEY = 'chiave-app-clienti-di-prova-0123456789abcdef';
const WEBHOOK = 'token-webhook-gestionale-di-prova-0123456789';

/** Simula la funzione `app_riparazioni` del database del gestionale. */
function fakeGestionaleDb() {
  const schede: SchedaGestionale[] = [
    {
      id: '11111111-2222-4333-8444-555555555555',
      numero: 42,
      codice_app: 'ABCD2345',
      created_at: '2026-12-10T09:00:00.000Z',
      updated_at: '2026-12-12T15:00:00.000Z',
      tipo: 'Mac',
      modello: 'MacBook Air M2',
      stato: 'in_lavorazione',
      difetto: 'Non si accende',
      consegna_prevista: '2026-12-18',
      storia: [
        { stato: 'accettata', ts: '2026-12-10T09:00:00.000Z' },
        { stato: 'diagnosi', ts: '2026-12-11T10:00:00.000Z' },
        { stato: 'in_lavorazione', ts: '2026-12-12T15:00:00.000Z' },
      ],
    },
  ];
  const calls: unknown[] = [];
  const fetchImpl = (async (url: URL, init: RequestInit) => {
    expect(String(url)).toBe('https://gestionale.example/rest/v1/rpc/app_riparazioni');
    expect((init.headers as Record<string, string>).apikey).toBe('anon-pubblica');
    const body = JSON.parse(String(init.body)) as { chiave: string; codici: string[] | null; ids: string[] | null };
    calls.push(body);
    if (body.chiave !== APP_KEY) return new Response('{"message":"chiave non valida"}', { status: 401 });
    const out = schede.filter((s) => body.codici?.includes(s.codice_app) || body.ids?.includes(s.id));
    return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { schede, calls, client: new DbGestionale('https://gestionale.example', 'anon-pubblica', APP_KEY, () => {}, fetchImpl) };
}

async function linkedEnv() {
  const env = await setup({ env: { GESTIONALE_WEBHOOK_TOKEN: WEBHOOK } });
  const db = fakeGestionaleDb();
  env.ctx.gestionale = db.client;
  return { env, db };
}

describe('gestionale su database: collegamento con il codice della ricevuta', () => {
  it('normalizza il codice e scarta i caratteri ambigui', () => {
    expect(normalizeLinkCode(' abcd-2345 ')).toBe('ABCD2345');
    expect(normalizeLinkCode('ABCD 2345')).toBe('ABCD2345');
    expect(normalizeLinkCode('ABC0-2345')).toBeNull();
    expect(normalizeLinkCode('ABCD234')).toBeNull();
  });

  it('collega la scheda, crea il dispositivo e porta la storia in timeline', async () => {
    const { env } = await linkedEnv();
    const token = await env.giulia();
    const bad = await env.call('POST', '/v1/repairs/link', { token, body: { code: 'ZZZZ-9999' } });
    expect(bad.status).toBe(404);
    const res = await env.call('POST', '/v1/repairs/link', { token, body: { code: 'abcd-2345' } });
    expect(res.status).toBe(200);
    expect(res.body.alreadyLinked).toBe(false);
    const repair = (await env.call('GET', `/v1/repairs/${res.body.repairId}`, { token })).body;
    expect(repair.code).toBe('BT-00042');
    expect(repair.status).toBe('in_repair');
    expect(repair.device.model).toBe('MacBook Air M2');
    expect(repair.device.category).toBe('mac');
    expect(repair.problemSummary).toBe('Non si accende');
    expect(repair.events.map((e: { status: string }) => e.status)).toEqual(expect.arrayContaining(['received', 'diagnosis', 'in_repair']));
    // La storia passata non genera una raffica di notifiche.
    const notes = (await env.call('GET', '/v1/notifications', { token })).body.items as { type: string; deepLink: string }[];
    expect(notes.filter((n) => n.deepLink?.includes(res.body.repairId)).map((n) => n.type)).toEqual(['repair.received']);

    const again = await env.call('POST', '/v1/repairs/link', { token, body: { code: 'ABCD2345' } });
    expect(again.body).toEqual({ repairId: res.body.repairId, alreadyLinked: true });
  });

  it('una scheda appartiene a un solo account', async () => {
    const { env } = await linkedEnv();
    expect((await env.call('POST', '/v1/repairs/link', { token: await env.giulia(), body: { code: 'ABCD2345' } })).status).toBe(200);
    const other = await env.call('POST', '/v1/repairs/link', { token: await env.marco(), body: { code: 'ABCD2345' } });
    expect(other.status).toBe(409);
  });

  it('blocca chi prova troppi codici sbagliati', async () => {
    const { env } = await linkedEnv();
    const token = await env.giulia();
    for (let i = 0; i < 10; i++) expect((await env.call('POST', '/v1/repairs/link', { token, body: { code: 'ZZZZ9999' } })).status).toBe(404);
    expect((await env.call('POST', '/v1/repairs/link', { token, body: { code: 'ABCD2345' } })).status).toBe(429);
  });

  it("l'avviso del gestionale aggiorna lo stato; pronta senza codice di ritiro in app", async () => {
    const { env, db } = await linkedEnv();
    const token = await env.giulia();
    const { repairId } = (await env.call('POST', '/v1/repairs/link', { token, body: { code: 'ABCD2345' } })).body;
    const s = db.schede[0]!;
    s.stato = 'pronta';
    s.storia.push({ stato: 'pronta', ts: '2026-12-14T08:30:00.000Z' });

    const denied = await env.call('POST', '/v1/integrations/gestionale-db/schede', { body: { id: s.id }, headers: { authorization: 'Bearer sbagliato' } });
    expect(denied.status).toBe(401);
    const ok = await env.call('POST', '/v1/integrations/gestionale-db/schede', { body: { id: s.id }, headers: { authorization: `Bearer ${WEBHOOK}` } });
    expect(ok.status).toBe(202);
    expect(ok.body.linked).toBe(true);

    const repair = (await env.call('GET', `/v1/repairs/${repairId}`, { token })).body;
    expect(repair.status).toBe('ready');
    expect(repair.pickup.code).toBeNull();
    const notes = (await env.call('GET', '/v1/notifications', { token })).body.items as { type: string; body: string }[];
    const ready = notes.find((n) => n.type === 'repair.ready');
    expect(ready?.body).toContain('Porta con te la ricevuta');
    expect(ready?.body).not.toContain('QR');
  });

  it("la lista rilegge le schede aperte, al massimo una volta al minuto", async () => {
    const { env, db } = await linkedEnv();
    const token = await env.giulia();
    const { repairId } = (await env.call('POST', '/v1/repairs/link', { token, body: { code: 'ABCD2345' } })).body;
    db.schede[0]!.storia.push({ stato: 'consegnata', ts: '2026-12-14T08:45:00.000Z' });
    env.clock.advance(61_000);
    const before = db.calls.length;
    await env.call('GET', '/v1/repairs', { token });
    await env.call('GET', '/v1/repairs', { token });
    expect(db.calls.length).toBe(before + 1);
    expect((await env.call('GET', `/v1/repairs/${repairId}`, { token })).body.status).toBe('delivered');
  });

  it('funzioni spente: prenotazioni e chat rispondono 501, meta lo dichiara', async () => {
    const { env } = await linkedEnv();
    const token = await env.giulia();
    const meta = (await env.call('GET', '/v1/meta')).body;
    expect(meta.features).toMatchObject({ bookings: false, supportChat: false, linkRepairByCode: true });
    const slots = await env.call('GET', `/v1/slots?locationId=${env.ids.location}&serviceMode=in_store&from=2026-12-15&days=3`, { token });
    expect(slots.status).toBe(501);
    const ticket = await env.call('POST', '/v1/tickets', { token, body: { category: 'other', subject: 'Ciao', body: 'Una domanda' } });
    expect(ticket.status).toBe(501);
  });
});

describe('configurazione di produzione', () => {
  const base = {
    NODE_ENV: 'production',
    DEMO_MODE: 'false',
    JWT_SECRET: 'x'.repeat(40),
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    OTP_PEPPER: 'p'.repeat(20),
    LINK_SIGNING_SECRET: 'l'.repeat(40),
    GESTIONALE_HMAC_SECRET: 'h'.repeat(40),
    INTERNAL_JOBS_SECRET: 'i'.repeat(30),
  };
  it('rifiuta motori demo in produzione', () => {
    expect(() => loadConfig({ ...base, AI_DRIVER: 'off', GESTIONALE_DRIVER: 'db' })).toThrow(/PAYMENTS_DRIVER/);
    expect(() => loadConfig({ ...base, PAYMENTS_DRIVER: 'off', GESTIONALE_DRIVER: 'db' })).toThrow(/AI_DRIVER/);
    expect(() => loadConfig({ ...base, PAYMENTS_DRIVER: 'off', AI_DRIVER: 'off' })).toThrow(/GESTIONALE_DRIVER/);
    expect(loadConfig({ ...base, PAYMENTS_DRIVER: 'off', AI_DRIVER: 'off', GESTIONALE_DRIVER: 'db' }).DEMO_MODE).toBe(false);
  });
});

describe('codici via email', () => {
  it('Brevo: manda solo il codice, niente SMS', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response('{}', { status: 201 });
    }) as unknown as typeof fetch;
    const s = new EmailOtpSender({ driver: 'brevo', apiKey: 'k', from: 'bottega@example.com', fromName: 'Bottega Tech' }, fetchImpl);
    await s.send({ channel: 'email', destination: 'cliente@example.com', code: '123456', purpose: 'login' });
    expect(sent[0]!.url).toBe('https://api.brevo.com/v3/smtp/email');
    const body = JSON.parse(String(sent[0]!.init.body));
    expect(body.to).toEqual([{ email: 'cliente@example.com' }]);
    expect(body.textContent).toContain('123456');
    expect((sent[0]!.init.headers as Record<string, string>)['api-key']).toBe('k');
    await expect(s.send({ channel: 'sms', destination: '+39333', code: '1', purpose: 'verify_phone' })).rejects.toThrow(/SMS/);
  });
});

describe('catalogo di produzione', () => {
  it('carica solo i piani mancanti, una volta sola', async () => {
    const { seedCatalog } = await import('../src/seed/catalog');
    const env = await setup({ seed: false });
    expect(await seedCatalog(env.ctx)).toBe(6);
    expect(await seedCatalog(env.ctx)).toBe(0);
    const plans = (await env.call('GET', '/v1/plans')).body as { code: string; monthlyCents: number; yearlyCents: number }[];
    expect(plans.find((p) => p.code === 'base')).toMatchObject({ monthlyCents: 690, yearlyCents: 6900 });
    expect(await env.store.table('users').count()).toBe(0);
    expect(await env.store.table('price_list_items').count()).toBe(0);
  });
});
