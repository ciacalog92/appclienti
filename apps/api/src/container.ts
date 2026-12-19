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
import { DbGestionale } from './infra/gestionale/db';
import { EmailOtpSender } from './infra/otp/email';
import { OffPaymentProvider } from './infra/payments/off';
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
import { ClaudeAgentModel, DemoAgentModel } from './infra/ai/agent';
import { MemoryWhatsApp } from './infra/whatsapp/memory';
import { MetaWhatsApp } from './infra/whatsapp/meta';
import { DemoAgentBackend } from './domain/agent/backend';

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
  if (config.EMAIL_DRIVER) {
    otp = new EmailOtpSender({
      driver: config.EMAIL_DRIVER,
      apiKey: required('EMAIL_API_KEY', config.EMAIL_API_KEY),
      from: required('EMAIL_FROM', config.EMAIL_FROM),
      fromName: config.EMAIL_FROM_NAME,
    });
  } else if (config.OTP_WEBHOOK_URL) otp = new HttpOtpSender(config.OTP_WEBHOOK_URL, config.gestionaleHmacSecret);
  else if (config.DEMO_MODE || config.NODE_ENV !== 'production') otp = new MemoryOtpSender((m) => log.info(m));
  else throw new Error('In produzione serve EMAIL_DRIVER (o OTP_WEBHOOK_URL) per inviare i codici');

  return {
    config,
    store,
    files,
    clock,
    log,
    cipher: createCipher(config.dataEncryptionKey),
    push: config.PUSH_DRIVER === 'expo' ? new ExpoPushSender(config.EXPO_ACCESS_TOKEN) : new MemoryPushSender((m) => log.info(m)),
    payments:
      config.PAYMENTS_DRIVER === 'stripe' ? new StripePaymentProvider() : config.PAYMENTS_DRIVER === 'off' ? new OffPaymentProvider() : new DemoPaymentProvider(),
    otp,
    identity: new JwksIdentityVerifier({ apple: config.APPLE_AUDIENCES, google: config.GOOGLE_CLIENT_IDS }),
    gestionale:
      config.GESTIONALE_DRIVER === 'http'
        ? new HttpGestionale(required('GESTIONALE_BASE_URL', config.GESTIONALE_BASE_URL), required('GESTIONALE_API_KEY', config.GESTIONALE_API_KEY), config.gestionaleHmacSecret)
        : config.GESTIONALE_DRIVER === 'db'
          ? new DbGestionale(
              required('GESTIONALE_DB_URL', config.GESTIONALE_DB_URL),
              required('GESTIONALE_DB_ANON_KEY', config.GESTIONALE_DB_ANON_KEY),
              required('GESTIONALE_APP_KEY', config.GESTIONALE_APP_KEY),
              (m, meta) => log.info(m, meta),
            )
          : new DemoGestionale(store, clock),
    ai:
      config.AI_DRIVER === 'anthropic'
        ? new ClaudeAiProvider(required('ANTHROPIC_API_KEY', config.ANTHROPIC_API_KEY), { fast: config.AI_MODEL_FAST, deep: config.AI_MODEL_DEEP })
        : new DemoAiProvider(),
    whatsapp:
      config.WHATSAPP_DRIVER === 'meta'
        ? new MetaWhatsApp(required('WHATSAPP_ACCESS_TOKEN', config.WHATSAPP_ACCESS_TOKEN), required('WHATSAPP_PHONE_NUMBER_ID', config.WHATSAPP_PHONE_NUMBER_ID), config.WHATSAPP_GRAPH_VERSION)
        : new MemoryWhatsApp(),
    agentModel:
      config.AI_DRIVER === 'anthropic'
        ? new ClaudeAgentModel(required('ANTHROPIC_API_KEY', config.ANTHROPIC_API_KEY), { fast: config.AI_MODEL_FAST, deep: config.AI_MODEL_DEEP })
        : new DemoAgentModel(),
    // Fase 1: magazzino e schede solo DEMO, anche con il gestionale vero collegato.
    agentBackend: new DemoAgentBackend(),
    ...overrides,
  };
}
