import { parseDeepLink } from '@bottega/shared';
import { describe, expect, it } from 'vitest';
import { processOutbox } from '../src/domain/jobs';
import { DAY } from '../src/lib/time';
import { lastPushTo, registerPush, setup } from './helpers';

const REF = 'SEED-BT-2026-0142';

describe('preventivo', () => {
  it('il cliente vede le righe del preventivo e la nota sui ricambi', async () => {
    const env = await setup();
    const token = await env.giulia();
    const repair = await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token });
    expect(repair.status).toBe(200);
    const q = repair.body.quote;
    expect(q.version).toBe(1);
    expect(q.canDecide).toBe(true);
    expect(q.totalCents).toBe(q.lines.reduce((s: number, l: { totalCents: number }) => s + l.totalCents, 0));
    expect(q.lines.find((l: { kind: string }) => l.kind === 'part').partTierLabel).toBeTruthy();
  });

  it('il gestionale pubblica una nuova versione: push, e la vecchia non si può più approvare', async () => {
    const env = await setup();
    const token = await env.giulia();
    const push = await registerPush(env, token);
    const res = await env.gest('POST', `/v1/integrations/gestionale/repairs/${REF}/quotes`, {
      version: 2,
      validUntil: new Date(env.clock.now().getTime() + 7 * DAY).toISOString(),
      lines: [
        { kind: 'part', description: 'Display OLED', partTier: 'premium', unitPriceCents: 13400, warrantyMonths: 12 },
        { kind: 'labor', description: 'Manodopera', unitPriceCents: 2500 },
        { kind: 'part', description: 'Vetro posteriore', partTier: 'premium', unitPriceCents: 6000 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(21900);
    const p = lastPushTo(env, push)!;
    expect(p.title).toBe('Preventivo da approvare');
    expect(parseDeepLink(p.data.deepLink)).toBe(`/riparazioni/${env.ids.repairQuote}/preventivo`);

    const stale = await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { token, body: { quoteVersion: 1, decision: 'approve' } });
    expect(stale.status).toBe(409);
    expect(stale.body.error.details.currentVersion).toBe(2);

    // stessa versione ripubblicata: nessun duplicato
    const again = await env.gest('POST', `/v1/integrations/gestionale/repairs/${REF}/quotes`, {
      version: 2,
      validUntil: new Date(env.clock.now().getTime() + 7 * DAY).toISOString(),
      lines: [{ kind: 'labor', description: 'altro', unitPriceCents: 1 }],
    });
    expect(again.body.id).toBe(res.body.id);
    expect(again.body.totalCents).toBe(21900);
  });

  it('approvazione: timeline, decisione inviata al gestionale, niente doppia risposta', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { token, body: { quoteVersion: 1, decision: 'approve' } });
    expect(res.status).toBe(200);
    expect(res.body.quote.status).toBe('approved');
    expect(res.body.events.some((e: { note: string | null }) => e.note?.includes('approvato'))).toBe(true);
    expect(res.body.amountDueCents).toBe(res.body.quote.totalCents);
    expect(res.body.canPayInApp).toBe(true);
    // La pratica resta in attesa finché il banco non la fa avanzare, ma il cliente vede che ha già risposto.
    expect(res.body.status).toBe('awaiting_approval');
    expect(res.body.needsAction).toBe(false);
    expect(res.body.statusLabel).toBe('Preventivo approvato');
    expect(res.body.statusDescription).toContain('Hai approvato');

    await processOutbox(env.ctx);
    const sent = env.gestionale.log.find((l) => l.kind === 'quote.decision');
    expect(sent?.payload).toMatchObject({ repairRef: REF, quoteVersion: 1, decision: 'approve' });

    const twice = await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { token, body: { quoteVersion: 1, decision: 'reject' } });
    expect(twice.status).toBe(409);
  });

  it('un preventivo scaduto non si può approvare', async () => {
    const env = await setup();
    env.clock.advance(30 * DAY);
    const token = await env.giulia();
    const res = await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { token, body: { quoteVersion: 1, decision: 'approve' } });
    expect(res.status).toBe(409);
  });

  it('rifiuto con motivazione', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, {
      token,
      body: { quoteVersion: 1, decision: 'reject', reason: 'Costa troppo' },
    });
    expect(res.status).toBe(200);
    expect(res.body.quote.status).toBe('rejected');
    expect(res.body.canPayInApp).toBe(false);
  });
});

describe('pagamento (DEMO, nessun addebito reale)', () => {
  async function approved() {
    const env = await setup();
    const token = await env.giulia();
    await env.call('POST', `/v1/repairs/${env.ids.repairQuote}/quote/decision`, { token, body: { quoteVersion: 1, decision: 'approve' } });
    return { env, token };
  }

  it('l’importo è calcolato dal server e la richiesta è idempotente', async () => {
    const { env, token } = await approved();
    const body = { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'pay-0001-abcdefgh', amountCents: 1 };
    const a = await env.call('POST', '/v1/payments/intents', { token, body });
    expect(a.status).toBe(201);
    expect(a.body.amountCents).toBe(15400);
    expect(a.body.demo).toBe(true);
    const b = await env.call('POST', '/v1/payments/intents', { token, body });
    expect(b.body.paymentId).toBe(a.body.paymentId);
    expect(env.payments.created.length).toBe(1);
    // stessa chiave per un altro oggetto: rifiutata
    const misuse = await env.call('POST', '/v1/payments/intents', {
      token,
      body: { purpose: 'subscription', referenceId: env.ids.subscription, idempotencyKey: 'pay-0001-abcdefgh' },
    });
    expect(misuse.status).toBe(409);
  });

  it('pagamento riuscito: ricevuta PDF scaricabile, push e sincronizzazione col gestionale', async () => {
    const { env, token } = await approved();
    const push = await registerPush(env, token);
    const intent = await env.call('POST', '/v1/payments/intents', {
      token,
      body: { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'pay-0002-abcdefgh' },
    });
    const confirm = await env.call('POST', `/v1/payments/${intent.body.paymentId}/demo-confirm`, { token, body: { outcome: 'success' } });
    expect(confirm.status).toBe(200);
    expect(confirm.body.status).toBe('succeeded');
    expect(confirm.body.receiptDocumentId).toBeTruthy();

    const p = lastPushTo(env, push)!;
    expect(p.title).toMatch(/pagamento/i);
    expect(parseDeepLink(p.data.deepLink)).toBe('/documenti');

    const link = await env.call('POST', `/v1/documents/${confirm.body.receiptDocumentId}/link`, { token });
    const url = new URL(link.body.url);
    const pdf = await env.call('GET', url.pathname + url.search);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(pdf.body as Uint8Array).subarray(0, 5).toString()).toBe('%PDF-');

    const repair = await env.call('GET', `/v1/repairs/${env.ids.repairQuote}`, { token });
    expect(repair.body.amountDueCents).toBe(0);
    expect(repair.body.canPayInApp).toBe(false);

    // la conferma ripetuta non genera una seconda ricevuta
    await env.call('POST', `/v1/payments/${intent.body.paymentId}/demo-confirm`, { token, body: { outcome: 'success' } });
    const receipts = await env.store.table('documents').findMany({ payment_id: intent.body.paymentId });
    expect(receipts.length).toBe(1);

    // un nuovo tentativo con la stessa chiave restituisce lo stesso pagamento riuscito
    const replay = await env.call('POST', '/v1/payments/intents', {
      token,
      body: { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'pay-0002-abcdefgh' },
    });
    expect(replay.body.paymentId).toBe(intent.body.paymentId);
    expect(replay.body.status).toBe('succeeded');

    await processOutbox(env.ctx);
    expect(env.gestionale.log.some((l) => l.kind === 'payment')).toBe(true);
  });

  it('pagamento rifiutato: nessuna ricevuta, push di avviso, si può riprovare', async () => {
    const { env, token } = await approved();
    const push = await registerPush(env, token);
    const intent = await env.call('POST', '/v1/payments/intents', {
      token,
      body: { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'pay-0003-abcdefgh' },
    });
    const failed = await env.call('POST', `/v1/payments/${intent.body.paymentId}/demo-confirm`, { token, body: { outcome: 'failure' } });
    expect(failed.body.status).toBe('failed');
    expect(failed.body.receiptDocumentId).toBeNull();
    expect(lastPushTo(env, push)!.body).not.toMatch(/\d{4} \d{4}/);
    const retry = await env.call('POST', '/v1/payments/intents', {
      token,
      body: { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'pay-0004-abcdefgh' },
    });
    expect(retry.body.paymentId).not.toBe(intent.body.paymentId);
    expect(retry.body.amountCents).toBe(15400);
  });

  it('senza preventivo approvato non c’è nulla da pagare; la caparra non è ancora attiva', async () => {
    const env = await setup();
    const token = await env.giulia();
    const res = await env.call('POST', '/v1/payments/intents', {
      token,
      body: { purpose: 'repair', referenceId: env.ids.repairQuote, idempotencyKey: 'pay-0005-abcdefgh' },
    });
    expect(res.status).toBe(409);
    const deposit = await env.call('POST', '/v1/payments/intents', {
      token,
      body: { purpose: 'deposit', referenceId: env.ids.repairQuote, idempotencyKey: 'pay-0006-abcdefgh' },
    });
    expect(deposit.status).toBe(501);
  });

  it('il webhook Stripe è spento finché i pagamenti reali non sono approvati', async () => {
    const env = await setup();
    const res = await env.call('POST', '/v1/webhooks/stripe', { body: {} });
    expect(res.status).toBe(501);
    const meta = await env.call('GET', '/v1/meta');
    expect(meta.body.paymentsMode).toBe('demo');
    expect(meta.body.demoMode).toBe(true);
  });
});
