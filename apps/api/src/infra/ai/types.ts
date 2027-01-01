import type { DeviceCategory, DiagnosisAnswer, ProblemCategory } from '@bottega/shared';
import { LIKELIHOODS, PROBLEM_CATEGORIES } from '@bottega/shared';
import { z } from 'zod';

/**
 * Porta AI. Gira solo sul server: le chiavi non arrivano mai all'app.
 * Il modello riceve soltanto categoria e modello del dispositivo, la
 * descrizione già ripulita, le risposte ai test e i NOMI degli interventi a
 * listino (mai prezzi): i prezzi li aggiunge il dominio dal listino.
 */

export interface AiTriageInput {
  deviceCategory: DeviceCategory;
  deviceModel: string;
  description: string;
}

export interface AiDiagnoseInput extends AiTriageInput {
  problemCategory: ProblemCategory;
  answers: { question: string; answer: DiagnosisAnswer }[];
  /** Interventi possibili dal listino, senza prezzi. */
  repairOptions: string[];
  /** true = caso complesso: modello superiore. */
  deep: boolean;
}

export const AiTriageSchema = z.object({
  problemCategory: z.enum(PROBLEM_CATEGORIES),
  complex: z.boolean().describe('true se il caso è ambiguo, coinvolge liquidi, più sintomi o la scheda logica'),
  confidence: z.number().describe('da 0 a 1'),
});
export type AiTriage = z.infer<typeof AiTriageSchema>;

export const AiDiagnosisSchema = z.object({
  summary: z.string().describe('2-3 frasi semplici, senza prezzi né tempi di riparazione'),
  causes: z
    .array(z.object({ title: z.string(), explanation: z.string(), likelihood: z.enum(LIKELIHOODS) }))
    .describe('da 1 a 3 cause, la più probabile per prima'),
  tips: z.array(z.string()).describe('al massimo 3 prove sicure che il cliente può fare da solo'),
  safetyWarning: z.string().nullable().describe('avviso di sicurezza se serve (liquidi, batteria gonfia, surriscaldamento), altrimenti null'),
  needsShopCheck: z.boolean(),
  confidence: z.number().describe('da 0 a 1: quanto sei sicuro della causa principale'),
});
export type AiDiagnosis = z.infer<typeof AiDiagnosisSchema>;

export interface AiProvider {
  /** true per il motore simulato della demo. */
  readonly simulated: boolean;
  /** Nome del motore usato per ciascun livello, salvato con la diagnosi. */
  engineName(deep: boolean): string;
  /** Classificazione rapida: modello economico. */
  triage(input: AiTriageInput): Promise<AiTriage>;
  /** Diagnosi: modello economico per i casi semplici, superiore per quelli complessi. */
  diagnose(input: AiDiagnoseInput): Promise<AiDiagnosis>;
}
