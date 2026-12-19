import type { Config } from '../config';
import type { AiProvider } from '../infra/ai/types';
import type { Cipher } from '../lib/crypto';
import type { Clock } from '../lib/time';
import type { FileStorage } from '../infra/files/storage';
import type { GestionaleClient } from '../infra/gestionale/types';
import type { IdentityVerifier } from '../infra/identity/verifier';
import type { OtpSender } from '../infra/otp/sender';
import type { PaymentProvider } from '../infra/payments/types';
import type { PushSender } from '../infra/push/types';
import type { Store } from '../infra/store/types';
import type { AgentModel } from '../infra/ai/agent';
import type { WhatsAppClient } from '../infra/whatsapp/types';
import type { AgentBackend } from './agent/backend';

export interface Logger {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

/** Dipendenze iniettate in tutti i servizi di dominio. */
export interface Ctx {
  config: Config;
  store: Store;
  files: FileStorage;
  clock: Clock;
  push: PushSender;
  payments: PaymentProvider;
  otp: OtpSender;
  identity: IdentityVerifier;
  gestionale: GestionaleClient;
  cipher: Cipher;
  log: Logger;
  ai: AiProvider;
  /** Agente clienti: canale WhatsApp, modello AI con strumenti, dati del negozio. */
  whatsapp: WhatsAppClient;
  agentModel: AgentModel;
  agentBackend: AgentBackend;
}

/** Utente autenticato che esegue la richiesta. */
export interface Actor {
  userId: string;
  sessionId: string;
}

export const nowIso = (ctx: Ctx): string => ctx.clock.now().toISOString();
