import { describe, expect, it } from 'vitest';
import type { AiDiagnoseInput, AiDiagnosis, AiProvider, AiTriage, AiTriageInput } from '../src/infra/ai/types';
import { setup, type TestEnv } from './helpers';

/** Motore finto che registra cosa riceve, per verificare cosa esce dal server. */
class SpyAi implements AiProvider {
  readonly simulated = false;
  triageCalls: AiTriageInput[] = [];
  diagnoseCalls: AiDiagnoseInput[] = [];
  constructor(
    private triageOut: AiTriage | Error,
    private diagnoseOut: AiDiagnosis | Error,
  ) {}
  engineName(deep: boolean) {
    return deep ? 'modello-superiore' : 'modello-economico';
  }
  async triage(input: AiTriageInput) {
    this.triageCalls.push(input);
    if (this.triageOut instanceof Error) throw this.triageOut;
    return this.triageOut;
  }
  async diagnose(input: AiDiagnoseInput) {
    this.diagnoseCalls.push(input);
    if (this.diagnoseOut instanceof Error) throw this.diagnoseOut;
    return this.diagnoseOut;
  }
}

const GOOD: AiDiagnosis = {
  summary: 'Probabilmente il vetro e il display sono danneggiati dalla caduta.',
  causes: [{ title: 'Display danneggiato', explanation: 'La caduta ha rotto il pannello.', likelihood: 'high' }],
  tips: ['Fai un backup.'],
  safetyWarning: null,
  needsShopCheck: true,
  confidence: 0.85,
};

async function withConsent(env: TestEnv): Promise<string> {
  const token = await env.giulia();
  await env.call('PUT', '/v1/me/consents', { token, body: { kind: 'ai_processing', granted: true } });
  return token;
}

const allYes = (questions: { id: string }[]) => ({ answers: questions.map((q) => ({ questionId: q.id, answer: 'yes' })) });

describe('diagnosi AI', () => {
  it('senza consenso AI la diagnosi non parte', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Lo schermo è rotto' } });
    expect(res.status).toBe(403);
    expect(res.body.error.details).toEqual({ consent: 'ai_processing' });
  });

  it('percorso completo nella demo: classifica, test guidati, risultato e prezzi dal listino', async () => {
    const env = await setup();
    const token = await withConsent(env);
    const start = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Mi è caduto e il vetro dello schermo è crepato' } });
    expect(start.status).toBe(201);
    expect(start.body).toMatchObject({ status: 'questions', problemCategory: 'screen', simulated: true, result: null });
    expect(start.body.questions).toHaveLength(3);

    const done = await env.call('POST', `/v1/diagnosis/${start.body.id}/answers`, { token, body: allYes(start.body.questions) });
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('done');
    expect(done.body.result.nextStep).toBe('book');
    expect(done.body.result.estimate.available).toBe(true);
    expect(done.body.result.estimate.minCents).toBeGreaterThan(0);
    expect(done.body.disclosure).toMatch(/prova/i);

    // non si risponde due volte
    expect((await env.call('POST', `/v1/diagnosis/${start.body.id}/answers`, { token, body: allYes(start.body.questions) })).status).toBe(409);
    const list = await env.call('GET', '/v1/diagnosis', { token });
    expect(list.body).toHaveLength(1);
  });

  it('il modello non riceve prezzi né dati sensibili e il testo salvato è mascherato', async () => {
    const env = await setup();
    const spy = new SpyAi({ problemCategory: 'screen', complex: false, confidence: 0.9 }, GOOD);
    env.ctx.ai = spy;
    const token = await withConsent(env);
    const start = await env.call('POST', '/v1/diagnosis', {
      token,
      body: { deviceId: env.ids.iphone, description: 'Schermo nero. IMEI 356938035643809, carta 4111 1111 1111 1111, codice sblocco 482913' },
    });
    await env.call('POST', `/v1/diagnosis/${start.body.id}/answers`, { token, body: allYes(start.body.questions) });

    const sent = JSON.stringify([spy.triageCalls, spy.diagnoseCalls]);
    for (const secret of ['356938035643809', '4111 1111 1111 1111', '482913', 'G7XQ2LMN4P']) expect(sent).not.toContain(secret);
    expect(sent).not.toMatch(/€|price|cents/i);
    expect(spy.diagnoseCalls[0]!.repairOptions.length).toBeGreaterThan(0);

    const stored = await env.store.table('diagnosis_sessions').get(start.body.id);
    expect(stored!.description).not.toContain('356938035643809');
    expect(stored!.description).not.toContain('4111 1111 1111 1111');
  });

  it('caso semplice → modello economico; caso complesso o molti "Non so" → modello superiore', async () => {
    const env = await setup();
    const token = await withConsent(env);
    const spy = new SpyAi({ problemCategory: 'screen', complex: false, confidence: 0.9 }, GOOD);
    env.ctx.ai = spy;
    const a = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Vetro rotto' } });
    await env.call('POST', `/v1/diagnosis/${a.body.id}/answers`, { token, body: allYes(a.body.questions) });
    const b = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Vetro rotto di nuovo' } });
    await env.call('POST', `/v1/diagnosis/${b.body.id}/answers`, {
      token,
      body: { answers: b.body.questions.map((q: { id: string }) => ({ questionId: q.id, answer: 'unsure' })) },
    });
    expect(spy.diagnoseCalls.map((c) => c.deep)).toEqual([false, true]);
    expect((await env.store.table('diagnosis_sessions').get(b.body.id))!.engine).toBe('modello-superiore');
  });

  it('prezzi o tempi scritti dal modello vengono scartati e si passa a un tecnico', async () => {
    const env = await setup();
    env.ctx.ai = new SpyAi({ problemCategory: 'screen', complex: false, confidence: 0.9 }, { ...GOOD, summary: 'Cambio schermo, circa 129,00 € in 2 ore.' });
    const token = await withConsent(env);
    const s = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Vetro rotto' } });
    const done = await env.call('POST', `/v1/diagnosis/${s.body.id}/answers`, { token, body: allYes(s.body.questions) });
    expect(JSON.stringify(done.body.result.summary)).not.toContain('129');
    expect(done.body.result).toMatchObject({ confidencePct: 0, nextStep: 'handoff', needsShopCheck: true });
  });

  it('errore del modello → risposta prudente, nessun 500', async () => {
    const env = await setup();
    env.ctx.ai = new SpyAi(new Error('rete giù'), new Error('rete giù'));
    const token = await withConsent(env);
    const s = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Non funziona bene' } });
    expect(s.body.problemCategory).toBe('other');
    const done = await env.call('POST', `/v1/diagnosis/${s.body.id}/answers`, { token, body: allYes(s.body.questions) });
    expect(done.status).toBe(200);
    expect(done.body.result.nextStep).toBe('handoff');
  });

  it('liquidi: avviso di sicurezza fisso, sotto soglia, passaggio al tecnico in chat', async () => {
    const env = await setup();
    const token = await withConsent(env);
    const s = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'È caduto in acqua di mare' } });
    expect(s.body.problemCategory).toBe('water');
    const done = await env.call('POST', `/v1/diagnosis/${s.body.id}/answers`, { token, body: allYes(s.body.questions) });
    expect(done.body.result.safetyWarning).toMatch(/non caricare/i);
    expect(done.body.result.nextStep).toBe('handoff');

    const h = await env.call('POST', `/v1/diagnosis/${s.body.id}/handoff`, { token });
    expect(h.body.status).toBe('handoff');
    expect(h.body.ticketId).toBeTruthy();
    const again = await env.call('POST', `/v1/diagnosis/${s.body.id}/handoff`, { token });
    expect(again.body.ticketId).toBe(h.body.ticketId);
    const ticket = await env.call('GET', `/v1/tickets/${h.body.ticketId}`, { token });
    expect(ticket.body.messages.some((m: { body: string }) => m.body.includes('acqua di mare'))).toBe(true);
  });

  it('domande sconosciute o risposte mancanti sono rifiutate', async () => {
    const env = await setup();
    const token = await withConsent(env);
    const s = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Batteria dura poco' } });
    const partial = await env.call('POST', `/v1/diagnosis/${s.body.id}/answers`, { token, body: { answers: [{ questionId: s.body.questions[0].id, answer: 'yes' }] } });
    expect(partial.status).toBe(422);
    const wrong = await env.call('POST', `/v1/diagnosis/${s.body.id}/answers`, { token, body: { answers: [{ questionId: 'inventata', answer: 'yes' }] } });
    expect(wrong.status).toBe(422);
  });

  it('un altro cliente non vede la diagnosi né usa i dispositivi altrui', async () => {
    const env = await setup();
    const token = await withConsent(env);
    const s = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Batteria dura poco' } });
    const marco = await env.marco();
    await env.call('PUT', '/v1/me/consents', { token: marco, body: { kind: 'ai_processing', granted: true } });
    expect((await env.call('GET', `/v1/diagnosis/${s.body.id}`, { token: marco })).status).toBe(404);
    expect((await env.call('POST', `/v1/diagnosis/${s.body.id}/handoff`, { token: marco })).status).toBe(404);
    expect((await env.call('POST', '/v1/diagnosis', { token: marco, body: { deviceId: env.ids.iphone, description: 'Batteria dura poco' } })).status).toBe(404);
  });

  it('revocando il consenso non si possono completare i test', async () => {
    const env = await setup();
    const token = await withConsent(env);
    const s = await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Batteria dura poco' } });
    env.clock.advance(1000);
    await env.call('PUT', '/v1/me/consents', { token, body: { kind: 'ai_processing', granted: false } });
    expect((await env.call('POST', `/v1/diagnosis/${s.body.id}/answers`, { token, body: allYes(s.body.questions) })).status).toBe(403);
  });

  it('le diagnosi sono nell’export dei dati personali', async () => {
    const env = await setup();
    const token = await withConsent(env);
    await env.call('POST', '/v1/diagnosis', { token, body: { deviceId: env.ids.iphone, description: 'Batteria dura poco' } });
    const exp = await env.call('GET', '/v1/me/export', { token });
    expect(exp.body.diagnoses).toHaveLength(1);
    expect(await env.store.table('diagnosis_sessions').count({ user_id: env.ids.giulia! })).toBe(1);
  });
});
