import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');
const list = z.string().transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  PUBLIC_BASE_URL: z.url().default('http://localhost:4000'),
  /** Predefinito: attiva fuori produzione, spenta in produzione. */
  DEMO_MODE: bool.optional(),
  STORE_DRIVER: z.enum(['memory', 'supabase', 'pocketbase']).default('memory'),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('documents'),
  POCKETBASE_URL: z.string().optional(),
  POCKETBASE_SUPERUSER_EMAIL: z.string().optional(),
  POCKETBASE_SUPERUSER_PASSWORD: z.string().optional(),
  PUSH_DRIVER: z.enum(['memory', 'expo']).default('memory'),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  /** `off`: piani visibili ma attivazione solo in negozio, nessun pagamento in app. */
  PAYMENTS_DRIVER: z.enum(['demo', 'stripe', 'off']).default('demo'),
  /** `db`: il gestionale attuale (sito statico + Supabase), letto con una chiave dedicata. */
  GESTIONALE_DRIVER: z.enum(['demo', 'http', 'db']).default('demo'),
  GESTIONALE_DB_URL: z.url().optional(),
  GESTIONALE_DB_ANON_KEY: z.string().optional(),
  GESTIONALE_APP_KEY: z.string().min(32).optional(),
  GESTIONALE_WEBHOOK_TOKEN: z.string().min(32).optional(),
  GESTIONALE_BASE_URL: z.string().optional(),
  GESTIONALE_API_KEY: z.string().optional(),
  GESTIONALE_HMAC_SECRET: z.string().min(32).optional(),
  OTP_WEBHOOK_URL: z.url().optional(),
  /** Invio email dei codici. Brevo funziona anche senza dominio (mittente verificato). */
  EMAIL_DRIVER: z.enum(['brevo', 'resend']).optional(),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.email().optional(),
  EMAIL_FROM_NAME: z.string().default('Bottega Tech'),
  FILES_DIR: z.string().default('./data/files'),
  JWT_SECRET: z.string().min(32).optional(),
  DATA_ENCRYPTION_KEY: z.string().optional(),
  OTP_PEPPER: z.string().min(16).optional(),
  LINK_SIGNING_SECRET: z.string().min(32).optional(),
  INTERNAL_JOBS_SECRET: z.string().min(24).optional(),
  APPLE_AUDIENCES: list.default([]),
  GOOGLE_CLIENT_IDS: list.default([]),
  CORS_ORIGINS: list.default(['http://localhost:8081', 'http://localhost:19006']),
  TRUST_PROXY: bool.default(false),
  SCRYPT_COST: z.coerce.number().int().default(32768),
  JOBS_INTERVAL_SECONDS: z.coerce.number().int().min(0).default(60),
  TERMS_VERSION: z.string().default('2026-12'),
  SUPPORT_PHONE: z.string().default('+39 0577 000000'),
  SHOP_WARRANTY_MONTHS: z.coerce.number().int().default(12),
  /** Diagnosi AI: `anthropic` usa Claude dal server; `demo` un motore simulato senza rete. */
  AI_DRIVER: z.enum(['demo', 'anthropic', 'off']).default('demo'),
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Modello economico: classificazione e casi semplici. */
  AI_MODEL_FAST: z.string().default('claude-haiku-5-5'),
  /** Modello superiore: casi complessi. */
  AI_MODEL_DEEP: z.string().default('claude-opus-5-5'),
  /** Sotto questa confidenza (0-100) la diagnosi passa a un tecnico. */
  AI_CONFIDENCE_THRESHOLD: z.coerce.number().int().min(0).max(100).default(60),

  /* ---------- Agente clienti WhatsApp + chat sito (Fase 1: solo prova) ---------- */
  /** Spento finché non lo si accende esplicitamente. */
  AGENT_ENABLED: bool.default(false),
  /** `memory`: nessun invio reale (test e demo). `meta`: WhatsApp Cloud API, solo verso WHATSAPP_TEST_RECIPIENTS. */
  WHATSAPP_DRIVER: z.enum(['memory', 'meta']).default('memory'),
  WHATSAPP_APP_SECRET: z.string().min(16).optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().regex(/^\d+$/).optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().min(16).optional(),
  WHATSAPP_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v23.0'),
  /**
   * Fase 1: gli unici numeri (formato internazionale, es. 393331234567) a cui
   * l'agente può scrivere. Qualsiasi altro destinatario viene bloccato.
   */
  WHATSAPP_TEST_RECIPIENTS: list.default([]),
  /** I template sono approvati da Meta? Finché è false, l'invio fuori finestra è solo simulato. */
  WHATSAPP_TEMPLATES_APPROVED: bool.default(false),
  /** Email degli utenti dell'app che possono usare la console (admin: anche costi, export e cancellazione). */
  AGENT_ADMIN_EMAILS: list.default([]),
  AGENT_STAFF_EMAILS: list.default([]),
  /** Tetto di spesa AI giornaliero: superato, l'agente passa tutto a una persona. */
  AGENT_DAILY_BUDGET_USD: z.coerce.number().min(0).default(5),
  /** true: ogni risposta dell'agente diventa una bozza da approvare in console. */
  AGENT_DRAFT_ALL: bool.default(false),
  AGENT_MEDIA_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  /** Messaggi per contatto in 10 minuti oltre i quali l'agente si ferma. */
  AGENT_RATE_LIMIT: z.coerce.number().int().min(1).default(20),
});

export type Env = z.infer<typeof EnvSchema>;

export interface Config extends Omit<Env, 'DEMO_MODE'> {
  DEMO_MODE: boolean;
  jwtSecret: string;
  dataEncryptionKey: string;
  otpPepper: string;
  linkSigningSecret: string;
  gestionaleHmacSecret: string;
  internalJobsSecret: string;
  generatedSecrets: string[];
  /**
   * Solo per la demo su Vercel con dati in memoria: più istanze del server non
   * condividono le sessioni, quindi il refresh token è firmato e ogni istanza
   * può riconoscerlo. Mai attivo con un database vero.
   */
  statelessSessions: boolean;
}

/**
 * Legge la configurazione. In demo i segreti mancanti vengono generati al
 * volo (validi fino al riavvio); in produzione sono obbligatori.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const raw = EnvSchema.parse(env);
  const parsed = { ...raw, DEMO_MODE: raw.DEMO_MODE ?? raw.NODE_ENV !== 'production' };
  const generated: string[] = [];
  const secret = (name: keyof Env, value: string | undefined, bytes = 48): string => {
    if (value) return value;
    if (parsed.NODE_ENV === 'production' && !parsed.DEMO_MODE) throw new Error(`${name} obbligatorio in produzione`);
    generated.push(name);
    return randomBytes(bytes).toString('base64url');
  };
  const dataKey = parsed.DATA_ENCRYPTION_KEY ?? (generated.push('DATA_ENCRYPTION_KEY'), randomBytes(32).toString('base64'));
  if (parsed.NODE_ENV === 'production' && !parsed.DEMO_MODE && !parsed.DATA_ENCRYPTION_KEY) {
    throw new Error('DATA_ENCRYPTION_KEY obbligatorio in produzione');
  }
  if (parsed.PAYMENTS_DRIVER === 'stripe' && parsed.DEMO_MODE) {
    throw new Error('Pagamenti reali e modalità demo non possono convivere');
  }
  if (parsed.NODE_ENV === 'production' && !parsed.DEMO_MODE) {
    if (parsed.PAYMENTS_DRIVER === 'demo') throw new Error('In produzione PAYMENTS_DRIVER deve essere stripe oppure off');
    if (parsed.AI_DRIVER === 'demo') throw new Error('In produzione AI_DRIVER deve essere anthropic oppure off');
    if (parsed.GESTIONALE_DRIVER === 'demo') throw new Error('In produzione GESTIONALE_DRIVER deve essere http oppure db');
  }
  if (parsed.WHATSAPP_DRIVER === 'meta') {
    for (const k of ['WHATSAPP_APP_SECRET', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_VERIFY_TOKEN'] as const) {
      if (!parsed[k]) throw new Error(`${k} obbligatorio con WHATSAPP_DRIVER=meta`);
    }
  }
  if (parsed.WHATSAPP_TEST_RECIPIENTS.some((n) => !/^\d{8,15}$/.test(n))) {
    throw new Error('WHATSAPP_TEST_RECIPIENTS: numeri in formato internazionale senza + né spazi');
  }
  return {
    ...parsed,
    jwtSecret: secret('JWT_SECRET', parsed.JWT_SECRET),
    dataEncryptionKey: dataKey,
    otpPepper: secret('OTP_PEPPER', parsed.OTP_PEPPER),
    linkSigningSecret: secret('LINK_SIGNING_SECRET', parsed.LINK_SIGNING_SECRET),
    gestionaleHmacSecret: secret('GESTIONALE_HMAC_SECRET', parsed.GESTIONALE_HMAC_SECRET),
    internalJobsSecret: secret('INTERNAL_JOBS_SECRET', parsed.INTERNAL_JOBS_SECRET),
    generatedSecrets: generated,
    statelessSessions: false,
  };
}
