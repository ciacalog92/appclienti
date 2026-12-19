import PocketBase from 'pocketbase';
import { describe, expect, it } from 'vitest';
import { uuid } from '../src/lib/crypto';
import { MemoryStore } from '../src/infra/store/memory';
import { buildFilter, fromPb, PocketBaseStore, toPb } from '../src/infra/store/pocketbase';
import { SupabaseStore } from '../src/infra/store/supabase';
import { RowNotFound, UniqueViolation, VersionConflict, type Store } from '../src/infra/store/types';
import { DEMO_PASSWORD } from '../src/seed/demo';
import { DEVICE, firstSlot, registerPush, setup } from './helpers';
import { FakePocketBase } from './fakes/pocketbase';
import { FakePostgrest } from './fakes/postgrest';

const drivers: [string, () => Store][] = [
  ['memoria', () => new MemoryStore()],
  ['Supabase (PostgREST simulato)', () => new SupabaseStore(new FakePostgrest())],
  ['PocketBase (simulato)', () => new PocketBaseStore(new FakePocketBase())],
];

const at = (min: number) => new Date(Date.UTC(2026, 11, 14, 9, min)).toISOString();

function user(over: Record<string, unknown> = {}) {
  return {
    id: uuid(),
    email: `u${Math.random().toString(36).slice(2, 8)}@example.com`,
    email_verified_at: null,
    phone: null,
    phone_verified_at: null,
    password_hash: null,
    full_name: 'Prova',
    senior_mode: false,
    terms_version: '2026-12',
    created_at: at(0),
    updated_at: at(0),
    deleted_at: null,
    ...over,
  };
}

describe.each(drivers)('adapter %s', (_name, make) => {
  it('inserisce, legge e normalizza null, date, interi e booleani', async () => {
    const s = make();
    const u = await s.table('users').insert(user({ email: 'a@example.com', senior_mode: true }));
    const got = await s.table('users').get(u.id);
    expect(got).toEqual(u);
    expect(got!.phone).toBeNull();
    expect(got!.created_at).toBe(at(0));
    expect(await s.table('users').get(uuid())).toBeNull();
  });

  it('filtri: uguale, null, IN (anche vuoto), confronti su date, ordine e limite', async () => {
    const s = make();
    const t = s.table('users');
    for (let i = 0; i < 5; i++) await t.insert(user({ full_name: `U${i}`, created_at: at(i * 10), phone: i % 2 ? `+3933300000${i}` : null }));
    expect(await t.count()).toBe(5);
    expect((await t.findMany({ phone: null })).length).toBe(3);
    expect((await t.findMany({ phone: { ne: null } })).length).toBe(2);
    expect((await t.findMany({ full_name: { in: ['U1', 'U3', 'X'] } })).map((u) => u.full_name).sort()).toEqual(['U1', 'U3']);
    expect(await t.findMany({ full_name: { in: [] } })).toEqual([]);
    expect(await t.count({ full_name: { in: [] } })).toBe(0);
    expect((await t.findMany({ created_at: { gte: at(20) } })).length).toBe(3);
    expect((await t.findMany({ created_at: { lt: at(20) }, phone: null })).length).toBe(1);
    const ordered = await t.findMany({}, { orderBy: 'created_at', desc: true, limit: 2 });
    expect(ordered.map((u) => u.full_name)).toEqual(['U4', 'U3']);
    expect(await t.count({ senior_mode: false })).toBe(5);
  });

  it('vincoli unici (con valori nulli ammessi più volte)', async () => {
    const s = make();
    const t = s.table('users');
    await t.insert(user({ email: 'dup@example.com' }));
    await expect(t.insert(user({ email: 'dup@example.com' }))).rejects.toBeInstanceOf(UniqueViolation);
    await t.insert(user({ email: null }));
    await t.insert(user({ email: null }));
    const x = await t.insert(user({ email: 'x@example.com' }));
    await expect(t.update(x.id, { email: 'dup@example.com' })).rejects.toBeInstanceOf(UniqueViolation);
  });

  it('aggiornamento con versione attesa, riga inesistente, cancellazioni', async () => {
    const s = make();
    const user1 = await s.table('users').insert(user());
    const dev = await s.table('devices').insert({
      id: uuid(),
      owner_user_id: user1.id,
      org_id: null,
      assigned_user_id: null,
      category: 'iphone',
      model: 'iPhone 13',
      capacity_gb: null,
      color: null,
      nickname: null,
      serial_enc: null,
      serial_last4: null,
      imei_enc: null,
      imei_last4: null,
      purchase_date: '2023-05-02',
      apple_warranty_until: null,
      shop_warranty_until: null,
      is_primary: true,
      created_at: at(0),
      archived_at: null,
    });
    expect(dev.purchase_date).toBe('2023-05-02');
    expect(dev.capacity_gb).toBeNull();
    const upd = await s.table('devices').update(dev.id, { capacity_gb: 256, nickname: 'Lavoro' });
    expect(upd).toMatchObject({ capacity_gb: 256, nickname: 'Lavoro', model: 'iPhone 13' });
    expect((await s.table('devices').update(dev.id, { nickname: null })).nickname).toBeNull();
    await expect(s.table('devices').update(uuid(), { nickname: 'x' })).rejects.toBeInstanceOf(RowNotFound);

    const repair = await s.table('repairs').insert({
      id: uuid(),
      code: 'BT-1',
      gestionale_ref: 'R-1',
      customer_user_id: user1.id,
      org_id: null,
      device_id: dev.id,
      booking_id: null,
      status: 'received',
      status_changed_at: at(0),
      problem_summary: 'x',
      technician_name: null,
      intake_at: at(0),
      estimated_ready_at: null,
      ready_at: null,
      completed_at: null,
      pickup_code_hash: null,
      pickup_code_enc: null,
      pickup_delegate_name: null,
      pickup_reminder_sent_at: null,
      version: 1,
      created_at: at(0),
      updated_at: at(0),
    });
    const v2 = await s.table('repairs').update(repair.id, { status: 'diagnosis', version: 2 }, { expectVersion: 1 });
    expect(v2.version).toBe(2);
    await expect(s.table('repairs').update(repair.id, { status: 'testing', version: 3 }, { expectVersion: 1 })).rejects.toBeInstanceOf(VersionConflict);

    expect(await s.table('repairs').deleteWhere({ customer_user_id: user1.id })).toBe(1);
    await s.table('devices').delete(dev.id);
    expect(await s.table('devices').get(dev.id)).toBeNull();
  });

  it('colonne json', async () => {
    const s = make();
    const row = await s.table('idempotency_keys').insert({ id: uuid(), scope: 's', key: 'k', response: { status: 201, body: { a: [1, 2] } }, created_at: at(0) });
    expect((await s.table('idempotency_keys').get(row.id))!.response).toEqual({ status: 201, body: { a: [1, 2] } });
  });
});

describe.each(drivers.slice(1))('logica dell’app su %s', (_name, make) => {
  it('dati demo, prenotazione, preventivo, pagamento e cancellazione account', async () => {
    const env = await setup({ store: make() });
    const reg = await env.call('POST', '/v1/auth/register', {
      body: { email: 'store@example.com', password: 'Passw0rdSicura', fullName: 'S', device: DEVICE, acceptedTermsVersion: '2026-12' },
    });
    expect(reg.status).toBe(201);
    const token = reg.body.accessToken;
    await registerPush(env, token);
    const dev = await env.call('POST', '/v1/devices', { token, body: { category: 'iphone', model: 'iPhone 13', imei: '356938035643809' } });
    expect(dev.status).toBe(201);
    const slot = await firstSlot(env, token, env.ids.location!);
    const b = await env.call('POST', '/v1/bookings', {
      token,
      body: { deviceId: dev.body.id, problemCategory: 'battery', locationId: env.ids.location, serviceMode: 'in_store', slotId: slot.id },
    });
    expect(b.status).toBe(201);

    const giulia = await env.giulia();
    const home = await env.call('GET', '/v1/home', { token: giulia });
    expect(home.status).toBe(200);
    expect(home.body.activeRepair.needsAction).toBe(true);
    await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { token: giulia, body: { quoteVersion: 1, decision: 'approve' } });
    const intent = await env.call('POST', '/v1/payments/intents', { token: giulia, body: { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'store-pay-00000001' } });
    expect(intent.status).toBe(201);
    const paid = await env.call('POST', `/v1/payments/${intent.body.paymentId}/demo-confirm`, { token: giulia, body: { outcome: 'success' } });
    expect(paid.body.status).toBe('succeeded');
    for (let i = 0; i < 6; i++) await env.call('POST', `/v1/demo/repairs/${env.ids.repairQuote}/advance`, { token: giulia });
    const repair = await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token: giulia });
    expect(repair.body.status).toBe('delivered');
    const marco = await env.marco();
    expect((await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token: marco })).status).toBe(404);

    const del = await env.call('DELETE', '/v1/me', { token: giulia, body: { confirm: 'ELIMINA', password: DEMO_PASSWORD } });
    expect(del.status).toBe(204);
  });
});

describe('dettagli PocketBase', () => {
  const pb = new PocketBase('http://pocketbase.invalid');

  it('filtri con escaping dell’SDK e date nel formato PocketBase', () => {
    const f = buildFilter(pb, 'users', { email: 'a"b@example.com', deleted_at: null, created_at: { gte: '2026-12-14T09:00:00.000Z' } });
    expect(f).toBe('email = "a\\"b@example.com" && deleted_at = \'\' && created_at >= "2026-12-14 09:00:00.000Z"');
    expect(buildFilter(pb, 'users', { email: { in: [] } })).toBeNull();
    expect(() => buildFilter(pb, 'users', { nope: 1 } as Record<string, unknown>)).toThrow();
  });

  it('andata e ritorno: null ↔ vuoto, date, interi annullabili', () => {
    const row = user({ phone: null, created_at: '2026-12-14T09:00:00.000Z' });
    const rec = toPb('users', row);
    expect(rec.phone).toBe('');
    expect(rec.created_at).toBe('2026-12-14 09:00:00.000Z');
    expect(fromPb('users', rec)).toEqual(row);
  });
});
