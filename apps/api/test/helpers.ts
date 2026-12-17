import type { AuthResultDTO } from '@bottega/shared';
import { loadConfig } from '../src/config';
import { buildContext, silentLogger } from '../src/container';
import type { Ctx } from '../src/domain/context';
import { createApp } from '../src/http/app';
import { MemoryFileStorage } from '../src/infra/files/storage';
import { DemoGestionale } from '../src/infra/gestionale/demo';
import { FakeIdentityVerifier } from '../src/infra/identity/verifier';
import { MemoryOtpSender } from '../src/infra/otp/sender';
import { DemoPaymentProvider } from '../src/infra/payments/demo';
import { MemoryPushSender } from '../src/infra/push/memory';
import { MemoryStore } from '../src/infra/store/memory';
import { PocketBaseStore } from '../src/infra/store/pocketbase';
import { SupabaseStore } from '../src/infra/store/supabase';
import type { Store } from '../src/infra/store/types';
import { FakePocketBase } from './fakes/pocketbase';
import { FakePostgrest } from './fakes/postgrest';
import { withDeterministicIds } from '../src/lib/crypto';
import { sign, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '../src/lib/signature';
import { ManualClock } from '../src/lib/time';
import { DEMO_PASSWORD, DEMO_USERS, seedDemo } from '../src/seed/demo';

/** Lunedì 14 dicembre 2026, 10:00 a Siena. */
export const START = '2026-12-14T09:00:00.000Z';
export const HMAC_SECRET = 'test-gestionale-hmac-secret-0123456789abcdef';
export const JOBS_SECRET = 'test-internal-jobs-secret-0123456789';
export const DEVICE = { name: 'Test iPhone', platform: 'ios' as const };

export type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Res {
  status: number;
  body: Json;
  headers: Headers;
  raw: Response;
}

export interface TestEnv {
  ctx: Ctx;
  app: ReturnType<typeof createApp>;
  clock: ManualClock;
  store: Store;
  push: MemoryPushSender;
  otp: MemoryOtpSender;
  payments: DemoPaymentProvider;
  gestionale: DemoGestionale;
  ids: Record<string, string>;
  /** Richiesta all'API; `token` aggiunge l'header Authorization. */
  call(method: string, path: string, opts?: { token?: string; body?: unknown; headers?: Record<string, string> }): Promise<Res>;
  /** Richiesta firmata come la manderebbe il gestionale. */
  gest(method: string, path: string, body?: unknown, opts?: { idempotencyKey?: string; secret?: string; timestamp?: string }): Promise<Res>;
  login(email: string, password?: string): Promise<AuthResultDTO>;
  giulia(): Promise<string>;
  marco(): Promise<string>;
}

/**
 * `TEST_STORE=supabase|pocketbase npm test` esegue l'intera suite sugli
 * adapter veri collegati ai simulatori (PostgREST con vincoli e chiavi esterne,
 * PocketBase con filtri e indici parziali).
 */
function storeFromEnv(): Store {
  const driver = process.env.TEST_STORE ?? 'memory';
  if (driver === 'supabase') return new SupabaseStore(new FakePostgrest());
  if (driver === 'pocketbase') return new PocketBaseStore(new FakePocketBase());
  return new MemoryStore();
}

export async function setup(opts: { seed?: boolean; family?: boolean; stateless?: boolean; env?: Record<string, string>; store?: Store } = {}): Promise<TestEnv> {
  const config = loadConfig({
    NODE_ENV: 'test',
    DEMO_MODE: 'true',
    SCRYPT_COST: '1024',
    JOBS_INTERVAL_SECONDS: '0',
    GESTIONALE_HMAC_SECRET: HMAC_SECRET,
    INTERNAL_JOBS_SECRET: JOBS_SECRET,
    ...opts.env,
  });
  if (opts.stateless) config.statelessSessions = true;
  const clock = new ManualClock(START);
  const store = opts.store ?? storeFromEnv();
  const push = new MemoryPushSender();
  const otp = new MemoryOtpSender();
  const payments = new DemoPaymentProvider();
  const gestionale = new DemoGestionale(store, clock);
  const ctx = await buildContext(config, {
    store,
    files: new MemoryFileStorage(),
    clock,
    push,
    otp,
    payments,
    gestionale,
    identity: new FakeIdentityVerifier(),
    log: silentLogger,
  });
  const seed = () => seedDemo(ctx, { family: opts.family ?? false });
  const ids = opts.seed === false ? {} : (opts.stateless ? await withDeterministicIds('test-demo', seed) : await seed()).ids;
  const app = createApp(ctx);

  const toRes = async (raw: Response): Promise<Res> => {
    const type = raw.headers.get('content-type') ?? '';
    const body = type.includes('json') ? await raw.json() : type.startsWith('text/') ? await raw.text() : raw.status === 204 ? null : new Uint8Array(await raw.arrayBuffer());
    return { status: raw.status, body, headers: raw.headers, raw };
  };

  const call: TestEnv['call'] = async (method, path, o = {}) => {
    const headers: Record<string, string> = { ...o.headers };
    if (o.token) headers.authorization = `Bearer ${o.token}`;
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    const raw = await app.request(path, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
    return toRes(raw);
  };

  const gest: TestEnv['gest'] = async (method, path, body, o = {}) => {
    const text = body === undefined ? '' : JSON.stringify(body);
    const ts = o.timestamp ?? String(clock.now().getTime());
    const headers: Record<string, string> = {
      [TIMESTAMP_HEADER]: ts,
      [SIGNATURE_HEADER]: sign(o.secret ?? HMAC_SECRET, ts, method, path, text),
    };
    if (text) headers['content-type'] = 'application/json';
    if (o.idempotencyKey) headers['idempotency-key'] = o.idempotencyKey;
    return toRes(await app.request(path, { method, headers, body: text || undefined }));
  };

  const login = async (email: string, password = DEMO_PASSWORD): Promise<AuthResultDTO> => {
    const res = await call('POST', '/v1/auth/login', { body: { email, password, device: DEVICE } });
    if (res.status !== 200) throw new Error(`login ${email}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body as AuthResultDTO;
  };

  return {
    ctx,
    app,
    clock,
    store,
    push,
    otp,
    payments,
    gestionale,
    ids,
    call,
    gest,
    login,
    giulia: async () => (await login(DEMO_USERS.giulia.email)).accessToken,
    marco: async () => (await login(DEMO_USERS.marco.email)).accessToken,
  };
}

/** Registra un token push demo per l'utente e lo restituisce. */
export async function registerPush(env: TestEnv, token: string, value = `ExponentPushToken[${Math.random().toString(36).slice(2)}]`) {
  const res = await env.call('POST', '/v1/push-tokens', { token, body: { token: value, platform: 'ios' } });
  if (res.status >= 300) throw new Error(`push token: ${res.status} ${JSON.stringify(res.body)}`);
  return value;
}

/** Ultima push ricevuta da un token. */
export function lastPushTo(env: TestEnv, pushToken: string) {
  return [...env.push.sent].reverse().find((m) => m.to === pushToken);
}

/** Primo slot libero per una sede/modalità. */
export async function firstSlot(env: TestEnv, token: string, locationId: string, mode = 'in_store') {
  const res = await env.call('GET', `/v1/slots?locationId=${locationId}&serviceMode=${mode}&days=7`, { token });
  if (res.status !== 200) throw new Error(`slots: ${res.status} ${JSON.stringify(res.body)}`);
  const slot = (res.body as { id: string; startsAt: string; endsAt: string }[])[0];
  if (!slot) throw new Error('nessuno slot libero');
  return slot;
}
