import { describe, expect, it } from 'vitest';
import { uuid } from '../src/lib/crypto';
import { setup, type TestEnv } from './helpers';

/** Tutto ciò che appartiene a Giulia e che Marco non deve poter vedere. */
async function giuliaResources(env: TestEnv) {
  const g = env.ids.giulia!;
  const doc = (await env.store.table('documents').findMany({ owner_user_id: g }))[0]!;
  const note = (await env.store.table('notifications').findMany({ user_id: g }))[0]!;
  const ticket = (await env.store.table('support_tickets').findMany({ user_id: g }))[0]!;
  const payment = (await env.store.table('payments').findMany({ user_id: g }))[0]!;
  return { doc, note, ticket, payment };
}

describe('isolamento tra clienti', () => {
  it('Marco non vede né modifica nulla di Giulia: sempre 404', async () => {
    const env = await setup();
    const marco = await env.marco();
    const { doc, note, ticket, payment } = await giuliaResources(env);
    const attempts: [string, string, unknown?][] = [
      ['GET', `/v1/devices/${env.ids.iphone}`],
      ['PATCH', `/v1/devices/${env.ids.iphone}`, { nickname: 'mio' }],
      ['DELETE', `/v1/devices/${env.ids.mac}`],
      ['GET', `/v1/estimate?deviceId=${env.ids.iphone}&problemCategory=screen`],
      ['GET', `/v1/repairs/${env.ids.repairQuote}`],
      ['POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { quoteVersion: 1, decision: 'approve' }],
      ['PUT', `/v1/repairs/${env.ids.repairQuote}/delegate`, { name: 'Marco' }],
      ['POST', '/v1/payments/intents', { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'marco-tenta-0000001' }],
      ['GET', `/v1/payments/${payment.id}`],
      ['POST', `/v1/documents/${doc.id}/link`],
      ['POST', `/v1/notifications/${note.id}/read`],
      ['GET', `/v1/tickets/${ticket.id}`],
      ['POST', `/v1/tickets/${ticket.id}/messages`, { body: 'ciao' }],
      ['POST', `/v1/subscriptions/${env.ids.subscription}/cancel`],
      ['POST', `/v1/demo/repairs/${env.ids.repairQuote}/advance`],
      ['POST', '/v1/bookings', { deviceId: env.ids.iphone, problemCategory: 'battery', locationId: env.ids.location, serviceMode: 'in_store', slotId: 'x' }],
      ['POST', '/v1/subscriptions', { planCode: 'base', interval: 'month', deviceIds: [env.ids.iphone], acceptedTermsVersion: '2026-12' }],
      ['POST', '/v1/tickets', { subject: 'x', category: 'other', message: 'x', deviceId: env.ids.iphone }],
    ];
    for (const [method, path, body] of attempts) {
      const res = await env.call(method, path, { token: marco, body });
      expect.soft(res.status, `${method} ${path}`).toBe(404);
    }
  });

  it('gli elenchi contengono solo i dati del cliente', async () => {
    const env = await setup();
    const marco = await env.marco();
    const giulia = await env.giulia();
    const lists = ['/v1/devices', '/v1/repairs', '/v1/bookings', '/v1/documents', '/v1/subscriptions', '/v1/tickets', '/v1/notifications'];
    for (const path of lists) {
      const m = await env.call('GET', path, { token: marco });
      const g = await env.call('GET', path, { token: giulia });
      expect(m.status).toBe(200);
      const mItems = (Array.isArray(m.body) ? m.body : m.body.items) as { id: string }[];
      const gItems = (Array.isArray(g.body) ? g.body : g.body.items) as { id: string }[];
      const overlap = mItems.filter((x) => gItems.some((y) => y.id === x.id));
      expect(overlap, path).toEqual([]);
    }
    const home = await env.call('GET', '/v1/home', { token: marco });
    expect(JSON.stringify(home.body)).not.toContain(env.ids.iphone!);
  });

  it('un link firmato non funziona per un altro documento o dopo la scadenza', async () => {
    const env = await setup();
    const giulia = await env.giulia();
    const docs = await env.store.table('documents').findMany({ owner_user_id: env.ids.giulia! });
    const link = await env.call('POST', `/v1/documents/${docs[0]!.id}/link`, { token: giulia });
    expect(link.status).toBe(200);
    const url = new URL(link.body.url);
    const ok = await env.call('GET', url.pathname + url.search);
    expect(ok.status).toBe(200);
    const swapped = await env.call('GET', url.pathname.replace(docs[0]!.id, docs[1]!.id) + url.search);
    expect(swapped.status).toBe(404);
    env.clock.advance(6 * 60_000);
    expect((await env.call('GET', url.pathname + url.search)).status).toBe(404);
  });
});

describe('famiglia e azienda', () => {
  async function family(env: TestEnv, role: 'member' | 'admin' = 'member', canApprove = false) {
    const org = await env.store.table('organizations').insert({
      id: uuid(),
      kind: 'family',
      name: 'Famiglia Rossi',
      owner_user_id: env.ids.giulia!,
      monthly_budget_cents: null,
      created_at: env.clock.now().toISOString(),
    });
    for (const [user, r] of [
      [env.ids.giulia!, 'owner'],
      [env.ids.marco!, role],
    ] as const) {
      await env.store.table('memberships').insert({
        id: uuid(),
        org_id: org.id,
        user_id: user,
        role: r,
        status: 'active',
        can_approve_quotes: user === env.ids.marco ? canApprove : true,
        spending_limit_cents: null,
        created_at: env.clock.now().toISOString(),
      });
    }
    // il Mac di Giulia entra nella famiglia ed è assegnato a Marco
    await env.store.table('devices').update(env.ids.mac!, { org_id: org.id, assigned_user_id: env.ids.marco! });
    return org;
  }

  it('il membro vede il dispositivo assegnato ma non può gestirlo', async () => {
    const env = await setup();
    await family(env);
    const marco = await env.marco();
    const list = await env.call('GET', '/v1/devices', { token: marco });
    const ids = (list.body as { id: string }[]).map((d) => d.id);
    expect(ids).toContain(env.ids.mac);
    expect(ids).not.toContain(env.ids.iphone);
    expect((await env.call('GET', `/v1/devices/${env.ids.mac}`, { token: marco })).status).toBe(200);
    expect((await env.call('PATCH', `/v1/devices/${env.ids.mac}`, { token: marco, body: { nickname: 'mio' } })).status).toBe(404);
    expect((await env.call('DELETE', `/v1/devices/${env.ids.mac}`, { token: marco })).status).toBe(404);
  });

  it('un membro rimosso perde subito l’accesso', async () => {
    const env = await setup();
    const org = await family(env);
    const marco = await env.marco();
    const m = await env.store.table('memberships').findOne({ org_id: org.id, user_id: env.ids.marco! });
    await env.store.table('memberships').update(m!.id, { status: 'removed' });
    expect((await env.call('GET', `/v1/devices/${env.ids.mac}`, { token: marco })).status).toBe(404);
  });

  it('l’amministratore della famiglia gestisce i dispositivi del gruppo', async () => {
    const env = await setup();
    const org = await family(env, 'admin');
    // un dispositivo di Marco messo nel gruppo è visibile e gestibile da Giulia (owner)
    const marcoDevice = (await env.store.table('devices').findMany({ owner_user_id: env.ids.marco! }))[0]!;
    await env.store.table('devices').update(marcoDevice.id, { org_id: org.id });
    const giulia = await env.giulia();
    const res = await env.call('PATCH', `/v1/devices/${marcoDevice.id}`, { token: giulia, body: { nickname: 'iPhone di Marco' } });
    expect(res.status).toBe(200);
  });
});
