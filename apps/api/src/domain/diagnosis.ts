import {
  AI_DISCLOSURE,
  DIAGNOSIS_ANSWER_LABELS,
  LIKELIHOOD_LABELS,
  PROBLEM_CATEGORY_LABELS,
  type DiagnosisAnswersInput,
  type DiagnosisDTO,
  type DiagnosisStartInput,
} from '@bottega/shared';
import { z } from 'zod';
import { AiDiagnosisSchema, type AiDiagnosis } from '../infra/ai/types';
import type { DiagnosisQuestion, DiagnosisResult, DiagnosisRow } from '../infra/store/schema';
import { uuid } from '../lib/crypto';
import { AppError, Conflict, NotFound, RateLimited, Validation } from '../lib/errors';
import { maskCardNumbers } from '../lib/mask';
import { audit } from './audit';
import { nowIso, type Actor, type Ctx } from './context';
import { fixedSafetyWarning, GUIDED_TESTS } from './diagnosis-tests';
import { requireDevice } from './policy';
import { estimate } from './pricing';
import { createTicket } from './support';

/**
 * Diagnosi AI guidata (PROGETTO §4.7):
 * 1. il cliente descrive il problema → classificazione col modello economico;
 * 2. risponde a 3 test guidati scritti dal negozio;
 * 3. diagnosi: modello economico per i casi semplici, superiore per quelli complessi;
 * 4. sotto soglia di confidenza → passaggio a un tecnico in chat.
 * Il modello non vede prezzi e non li scrive: la stima arriva dal listino.
 * Serve il consenso `ai_processing`, revocabile in ogni momento.
 */

const MAX_PER_DAY = 10;

/** Segnali di prezzi o tempi nel testo del modello: in quel caso l'output si scarta. */
const MONEY_OR_TIME = /€|\beur(o|i)?\b|\b\d+[.,]\d{2}\b|\b\d+\s?(minut[oi]|or[ae]|giorn[oi]|settiman[ae])\b/i;

const StrictDiagnosis = AiDiagnosisSchema.extend({
  summary: z.string().trim().min(1).max(600),
  causes: z
    .array(z.object({ title: z.string().trim().min(1).max(120), explanation: z.string().trim().min(1).max(400), likelihood: AiDiagnosisSchema.shape.causes.element.shape.likelihood }))
    .min(1)
    .max(3),
  tips: z.array(z.string().trim().min(1).max(240)).max(3),
  safetyWarning: z.string().trim().max(400).nullable(),
  confidence: z.number().min(0).max(1),
});

/** Ripulisce il testo prima di salvarlo e di mandarlo al modello. */
export function redactDescription(text: string): string {
  let out = maskCardNumbers(text).text;
  out = out.replace(/\b\d{15}\b/g, '•••'); // IMEI
  out = out.replace(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10,12}\b/g, '•••'); // seriali
  out = out.replace(/\b(codice|pin|password|passcode)\b[^\n.]{0,20}?\b\d{4,8}\b/gi, (m) => m.replace(/\d{4,8}/, '•••'));
  return out;
}

async function requireAiConsent(ctx: Ctx, userId: string): Promise<void> {
  const rows = await ctx.store.table('consents').findMany({ user_id: userId, kind: 'ai_processing' }, { orderBy: 'created_at', desc: true, limit: 1 });
  if (!rows[0]?.granted) {
    throw new AppError(403, 'forbidden', 'Per usare la diagnosi AI serve il tuo consenso. Puoi darlo qui o in Privacy.', { consent: 'ai_processing' });
  }
}

async function requireSession(ctx: Ctx, actor: Actor, id: string): Promise<DiagnosisRow> {
  const row = await ctx.store.table('diagnosis_sessions').get(id);
  if (!row || row.user_id !== actor.userId) throw NotFound('Diagnosi non trovata');
  return row;
}

export async function toDiagnosisDTO(ctx: Ctx, row: DiagnosisRow): Promise<DiagnosisDTO> {
  const device = await ctx.store.table('devices').get(row.device_id);
  const threshold = ctx.config.AI_CONFIDENCE_THRESHOLD;
  let result: DiagnosisDTO['result'] = null;
  if (row.result && row.confidence_pct !== null) {
    const pct = row.confidence_pct;
    result = {
      summary: row.result.summary,
      causes: row.result.causes.map((c) => ({ ...c, likelihoodLabel: LIKELIHOOD_LABELS[c.likelihood] })),
      tips: row.result.tips,
      safetyWarning: row.result.safetyWarning,
      confidencePct: pct,
      confidenceLabel: pct >= 80 ? 'Alta' : pct >= threshold ? 'Media' : 'Bassa',
      needsShopCheck: row.result.needsShopCheck,
      // Prezzi sempre dal listino attuale, mai salvati dal modello.
      estimate: device && row.problem_category ? await estimate(ctx, device, row.problem_category) : null,
      nextStep: pct >= threshold ? 'book' : 'handoff',
    };
  }
  return {
    id: row.id,
    status: row.status,
    device: { id: row.device_id, model: device?.nickname ?? device?.model ?? 'Dispositivo', category: device?.category ?? 'iphone' },
    description: row.description,
    problemCategory: row.problem_category,
    problemLabel: row.problem_category ? PROBLEM_CATEGORY_LABELS[row.problem_category] : null,
    questions: row.questions,
    result,
    disclosure: ctx.ai.simulated ? 'Risposta automatica di prova: nella demo un motore simulato sostituisce l’AI. Non sostituisce la verifica del tecnico.' : AI_DISCLOSURE,
    simulated: ctx.ai.simulated,
    ticketId: row.ticket_id,
    createdAt: row.created_at,
  };
}

export async function startDiagnosis(ctx: Ctx, actor: Actor, input: DiagnosisStartInput): Promise<DiagnosisDTO> {
  const device = await requireDevice(ctx, actor.userId, input.deviceId);
  await requireAiConsent(ctx, actor.userId);
  const since = new Date(ctx.clock.now().getTime() - 24 * 3600_000).toISOString();
  const recent = await ctx.store.table('diagnosis_sessions').count({ user_id: actor.userId, created_at: { gte: since } });
  if (recent >= MAX_PER_DAY) throw RateLimited('Hai fatto molte diagnosi oggi: scrivici in chat e ti aiuta un tecnico.');

  const description = redactDescription(input.description);
  let problemCategory: DiagnosisRow['problem_category'] = 'other';
  let complex = true;
  try {
    const t = await ctx.ai.triage({ deviceCategory: device.category, deviceModel: device.model, description });
    problemCategory = t.problemCategory;
    complex = t.complex || t.confidence < 0.5;
  } catch (err) {
    ctx.log.warn('ai.triage_failed', { error: String(err) });
  }
  const questions: DiagnosisQuestion[] = GUIDED_TESTS[problemCategory].map((q) => ({ ...q, answer: null }));
  const now = nowIso(ctx);
  const row = await ctx.store.table('diagnosis_sessions').insert({
    id: uuid(),
    user_id: actor.userId,
    device_id: device.id,
    description,
    problem_category: problemCategory,
    status: 'questions',
    complexity: complex ? 'complex' : 'simple',
    questions,
    result: null,
    confidence_pct: null,
    engine: ctx.ai.engineName(false),
    ticket_id: null,
    created_at: now,
    updated_at: now,
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'diagnosis.started', entity: 'diagnosis', entityId: row.id });
  return toDiagnosisDTO(ctx, row);
}

function unsafeText(d: AiDiagnosis): boolean {
  const texts = [d.summary, d.safetyWarning ?? '', ...d.tips, ...d.causes.flatMap((c) => [c.title, c.explanation])];
  return texts.some((t) => MONEY_OR_TIME.test(t));
}

const FALLBACK_RESULT: DiagnosisResult = {
  summary: 'Non riesco a capire la causa con sicurezza. Un tecnico può aiutarti in chat o con una verifica in negozio.',
  causes: [{ title: 'Serve una verifica in negozio', explanation: 'Le informazioni raccolte non bastano per una risposta affidabile.', likelihood: 'medium' }],
  tips: ['Fai un backup prima di portare il dispositivo in negozio.'],
  safetyWarning: null,
  needsShopCheck: true,
};

export async function answerDiagnosis(ctx: Ctx, actor: Actor, id: string, input: DiagnosisAnswersInput): Promise<DiagnosisDTO> {
  const row = await requireSession(ctx, actor, id);
  if (row.status !== 'questions') throw Conflict('Hai già completato questi test');
  await requireAiConsent(ctx, actor.userId);
  const device = await requireDevice(ctx, actor.userId, row.device_id);

  const given = new Map(input.answers.map((a) => [a.questionId, a.answer]));
  for (const qid of given.keys()) if (!row.questions.some((q) => q.id === qid)) throw Validation('Domanda non valida');
  const questions = row.questions.map((q) => ({ ...q, answer: given.get(q.id) ?? null }));
  if (questions.some((q) => !q.answer)) throw Validation('Rispondi a tutte le domande (va bene anche "Non so")');

  const category = row.problem_category ?? 'other';
  const answers = Object.fromEntries(questions.map((q) => [q.id, q.answer!]));
  const unsure = questions.filter((q) => q.answer === 'unsure').length;
  const deep = row.complexity === 'complex' || unsure >= 2;
  const price = await estimate(ctx, device, category);

  let result: DiagnosisResult = FALLBACK_RESULT;
  let pct = 0;
  try {
    const raw = await ctx.ai.diagnose({
      deviceCategory: device.category,
      deviceModel: device.model,
      description: row.description,
      problemCategory: category,
      answers: questions.map((q) => ({ question: q.text, answer: q.answer! })),
      repairOptions: price.options.map((o) => o.repairType + (o.tierLabel ? ` (${o.tierLabel})` : '')),
      deep,
    });
    const d = StrictDiagnosis.parse(raw);
    if (unsafeText(d)) throw new Error('prezzi o tempi nel testo del modello');
    result = { summary: d.summary, causes: d.causes, tips: d.tips, safetyWarning: d.safetyWarning, needsShopCheck: d.needsShopCheck || d.confidence < 0.8 };
    pct = Math.round(d.confidence * 100);
  } catch (err) {
    ctx.log.warn('ai.diagnose_failed', { error: String(err), diagnosisId: row.id });
  }
  const fixed = fixedSafetyWarning(category, answers);
  if (fixed) result = { ...result, safetyWarning: fixed, needsShopCheck: true };

  const updated = await ctx.store.table('diagnosis_sessions').update(row.id, {
    questions,
    result,
    confidence_pct: pct,
    status: 'done',
    engine: ctx.ai.engineName(deep),
    updated_at: nowIso(ctx),
  });
  await audit(ctx, { actorKind: 'user', actorId: actor.userId, action: 'diagnosis.completed', entity: 'diagnosis', entityId: row.id, meta: { confidencePct: pct, deep } });
  return toDiagnosisDTO(ctx, updated);
}

/** Passa la diagnosi a un tecnico: apre una chat con il riepilogo. */
export async function handoffDiagnosis(ctx: Ctx, actor: Actor, id: string): Promise<DiagnosisDTO> {
  const row = await requireSession(ctx, actor, id);
  if (row.ticket_id) return toDiagnosisDTO(ctx, row);
  const label = row.problem_category ? PROBLEM_CATEGORY_LABELS[row.problem_category] : 'Problema da capire';
  const lines = [
    `Ho fatto la diagnosi guidata nell’app. Problema: ${row.description}`,
    ...row.questions.filter((q) => q.answer).map((q) => `• ${q.text} ${DIAGNOSIS_ANSWER_LABELS[q.answer!]}`),
    row.result ? `Risultato automatico: ${row.result.summary}` : '',
  ].filter(Boolean);
  const ticket = await createTicket(ctx, actor, { subject: `Diagnosi: ${label}`.slice(0, 120), category: 'device_help', message: lines.join('\n').slice(0, 4000), deviceId: row.device_id });
  const updated = await ctx.store.table('diagnosis_sessions').update(row.id, { ticket_id: ticket.id, status: 'handoff', updated_at: nowIso(ctx) });
  return toDiagnosisDTO(ctx, updated);
}

export async function getDiagnosis(ctx: Ctx, actor: Actor, id: string): Promise<DiagnosisDTO> {
  return toDiagnosisDTO(ctx, await requireSession(ctx, actor, id));
}

export async function listDiagnoses(ctx: Ctx, actor: Actor): Promise<DiagnosisDTO[]> {
  const rows = await ctx.store.table('diagnosis_sessions').findMany({ user_id: actor.userId }, { orderBy: 'created_at', desc: true, limit: 20 });
  return Promise.all(rows.map((r) => toDiagnosisDTO(ctx, r)));
}
