import { createClient } from '@supabase/supabase-js';
import PocketBase from 'pocketbase';
import type { Config } from './config';
import { createCipher } from './lib/crypto';
import { ClaudeAiProvider } from './infra/ai/claude';
import { DemoAiProvider } from './infra/ai/demo';
import { systemClock } from './lib/time';
import type { Ctx, Logger } from './domain/context';
import { LocalFileStorage } from './infra/files/local';
import { MemoryFileStorage, SupabaseFileStorage, type FileStorage, type SupabaseStorageLike } from './infra/files/storage';
import { DemoGestionale } from './infra/gestionale/demo';
import { HttpGestionale } from './infra/gestionale/http';
import { JwksIdentityVerifier } from './infra/identity/verifier';
import { HttpOtpSender } from './infra/otp/http';
import { MemoryOtpSender, type OtpSender } from './infra/otp/sender';
import { DemoPaymentProvider } from './infra/payments/demo';
import { StripePaymentProvider } from './infra/payments/stripe';
import { ExpoPushSender } from './infra/push/expo';
import { MemoryPushSender } from './infra/push/memory';
import { MemoryStore } from './infra/store/memory';
import { PocketBaseStore, type PocketBaseLike } from './infra/store/pocketbase';
import { SupabaseStore, type SupabaseLike } from './infra/store/supabase';
import type { Store } from './infra/store/types';

export const consoleLogger: Logger = {
  info: (msg, meta) => console.log(JSON.stringify({ level: 'info', msg, ...meta })),
  warn: (msg, meta) => console.warn(JSON.stringify({ level: 'warn', msg, ...meta })),
  error: (msg, meta) => console.error(JSON.stringify({ level: 'error', msg, ...meta })),
};

export const silentLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} };

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} mancante`);
  return value;
}

async function buildStore(config: Config): Promise<{ store: Store; files: FileStorage }> {
  if (config.STORE_DRIVER === 'supabase') {
    const client = createClient(required('SUPABASE_URL', config.SUPABASE_URL), required('SUPABASE_SERVICE_ROLE_KEY', config.SUPABASE_SERVICE_ROLE_KEY), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return {
      store: new SupabaseStore(client as unknown as SupabaseLike),
      files: new SupabaseFileStorage(client as unknown as SupabaseStorageLike, config.SUPABASE_STORAGE_BUCKET),
    };
  }
  if (config.STORE_DRIVER === 'pocketbase') {
    const pb = new PocketBase(required('POCKETBASE_URL', config.POCKETBASE_URL));
    pb.autoCancellation(false);
    await pb
      .collection('_superusers')
      .authWithPassword(required('POCKETBASE_SUPERUSER_EMAIL', config.POCKETBASE_SUPERUSER_EMAIL), required('POCKETBASE_SUPERUSER_PASSWORD', config.POCKETBASE_SUPERUSER_PASSWORD), {
        autoRefreshThreshold: 30 * 60,
      });
    return { store: new PocketBaseStore(pb as unknown as PocketBaseLike), files: new LocalFileStorage(config.FILES_DIR) };
  }
  return { store: new MemoryStore(), files: new MemoryFileStorage() };
}

/** Collega porte e adapter secondo la configurazione. `overrides` serve ai test. */
export async function buildContext(config: Config, overrides: Partial<Ctx> = {}): Promise<Ctx> {
  const log = overrides.log ?? consoleLogger;
  const { store, files } = overrides.store ? { store: overrides.store, files: overrides.files ?? new MemoryFileStorage() } : await buildStore(config);
  const clock = overrides.clock ?? systemClock;

  let otp: OtpSender;
  if (config.OTP_WEBHOOK_URL) otp = new HttpOtpSender(config.OTP_WEBHOOK_URL, config.gestionaleHmacSecret);
  else if (config.DEMO_MODE || config.NODE_ENV !== 'production') otp = new MemoryOtpSender((m) => log.info(m));
  else throw new Error('OTP_WEBHOOK_URL obbligatorio in produzione: serve un servizio che consegni email e SMS');

  return {
    config,
    store,
    files,
    clock,
    log,
    cipher: createCipher(config.dataEncryptionKey),
    push: config.PUSH_DRIVER === 'expo' ? new ExpoPushSender(config.EXPO_ACCESS_TOKEN) : new MemoryPushSender((m) => log.info(m)),
    payments: config.PAYMENTS_DRIVER === 'stripe' ? new StripePaymentProvider() : new DemoPaymentProvider(),
    otp,
    identity: new JwksIdentityVerifier({ apple: config.APPLE_AUDIENCES, google: config.GOOGLE_CLIENT_IDS }),
    gestionale:
      config.GESTIONALE_DRIVER === 'http'
        ? new HttpGestionale(required('GESTIONALE_BASE_URL', config.GESTIONALE_BASE_URL), required('GESTIONALE_API_KEY', config.GESTIONALE_API_KEY), config.gestionaleHmacSecret)
        : new DemoGestionale(store, clock),
    ai:
      config.AI_DRIVER === 'anthropic'
        ? new ClaudeAiProvider(required('ANTHROPIC_API_KEY', config.ANTHROPIC_API_KEY), { fast: config.AI_MODEL_FAST, deep: config.AI_MODEL_DEEP })
        : new DemoAiProvider(),
    ...overrides,
  };
}
